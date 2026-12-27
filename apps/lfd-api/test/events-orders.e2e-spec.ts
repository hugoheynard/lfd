/**
 * E2E **les commandes et les jours d'un événement**
 * (`documentation/evenements/les-evenements.md`, § 2 et § 8).
 *
 * Ce que seul le vrai SQL et le vrai câblage prouvent :
 * - une commande par jour et par adresse, relue dans l'ordre du temps ;
 * - une modification vide les colonnes de l'autre acheminement ;
 * - un événement déplacé emmène ses commandes et ses fiches, et une fiche ne
 *   s'imprime qu'avec le dossier de SON jour ;
 * - une ligne d'avant, sans jour ni fin, se lit comme un événement d'un jour ;
 * - les `CHECK` refusent une ligne incohérente écrite en direct.
 *
 * Doublée : la signature du jeton staff.
 */
import type {
  EventDetailView,
  EventOrderCreated,
  EventOrderPayload,
  EventSummaryView,
} from "@lfd/backoffice-contracts";

import { InForceFunctionSheetsReader } from "../src/production/channels/events/index.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createEvent, seedCustomer } from "./events-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { seedPickupPoint } from "./promotion-fixtures.js";

const ROUTE = "/admin/events";
const POINT = "pk_events";
const PICKUP = { method: "pickup", pickupAddressId: POINT } as const;
const DELIVERY = {
  method: "delivery",
  address: {
    label: "Salle",
    ligne1: "12 rue des Pistes",
    ligne2: "",
    codePostal: "73150",
    ville: "Val d'Isère",
    pays: "France",
  },
} as const;
const READER_ROLE = {
  key: "lecteur-commandes-evenement",
  label: "Lecteur des événements",
  grants: [{ resource: "events", action: "read" }],
} as const;
const PDF = Buffer.from("%PDF-1.7\n%fin\n", "latin1");

const FIRST = serviceDay(10);
const SECOND = serviceDay(11);

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await seedPickupPoint(ctx, POINT, "Labo");
});

function admin() {
  return ctx.asSub(E2E_STAFF_SUB);
}

/** Deux jours, et un client enregistré. */
async function readyEvent(): Promise<string> {
  const id = await createEvent(ctx, FIRST, SECOND);
  const who = await seedCustomer(ctx);
  await admin()
    .put(`${ROUTE}/${id}/order-terms`)
    .send({ ...who, settlement: "transfer", deposit: null })
    .expect(204);
  return id;
}

function order(over: Partial<EventOrderPayload> = {}): EventOrderPayload {
  return { name: "Cocktail", day: FIRST, time: "18:00", fulfillment: DELIVERY, ...over };
}

function add(eventId: string, payload: EventOrderPayload, key = freshIntent(), agent = admin()) {
  return agent.post(`${ROUTE}/${eventId}/orders`).set(INTENT_KEY, key).send(payload);
}

async function added(eventId: string, over: Partial<EventOrderPayload> = {}): Promise<string> {
  return jsonBody<EventOrderCreated>(await add(eventId, order(over)).expect(201)).id;
}

async function detail(eventId: string): Promise<EventDetailView> {
  return jsonBody<EventDetailView>(await admin().get(`${ROUTE}/${eventId}`).expect(200));
}

async function deposit(eventId: string, fileName: string, day?: string): Promise<string> {
  const request = admin()
    .post(`${ROUTE}/${eventId}/function-sheets`)
    .set(INTENT_KEY, freshIntent());
  if (day !== undefined) {
    void request.field("day", day);
  }
  const response = await request
    .attach("file", PDF, { filename: fileName, contentType: "application/pdf" })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

/** Les fiches que le fournil imprimerait ce jour-là, par le canal. */
async function printedOn(day: string): Promise<readonly string[]> {
  const sheets = await ctx.app.get(InForceFunctionSheetsReader).inForceOn(day);
  return sheets.map(({ fileName }) => fileName);
}

function refusalCode(response: Parameters<typeof jsonBody>[0]): string {
  return jsonBody<{ code: string }>(response).code;
}

describe("les commandes", () => {
  it("plusieurs, sur deux jours et deux adresses, relues dans l'ordre du temps", async () => {
    const id = await readyEvent();
    await added(id, { name: "Brunch", day: SECOND, time: "10:00", fulfillment: PICKUP });
    await added(id, { name: "Sans heure", time: null });
    await added(id, { name: "Cocktail" });
    await added(id, { name: "Petit-déjeuner", time: "08:00" });

    const { orders } = await detail(id);
    expect(orders.map(({ name, day, time }) => [name, day, time])).toEqual([
      ["Petit-déjeuner", FIRST, "08:00"],
      ["Cocktail", FIRST, "18:00"],
      ["Sans heure", FIRST, null],
      ["Brunch", SECOND, "10:00"],
    ]);
    expect(orders[0]?.fulfillment).toEqual(DELIVERY);
    expect(orders[3]?.fulfillment).toEqual({ ...PICKUP, pickupName: "Labo" });
    const rows = jsonBody<EventSummaryView[]>(await admin().get(ROUTE).expect(200));
    expect(rows).toMatchObject([{ id, date: FIRST, endDate: SECOND, orderCount: 4 }]);
  });

  it("s'ajoute une fois par intention", async () => {
    const id = await readyEvent();
    const key = freshIntent();
    const first = jsonBody<EventOrderCreated>(await add(id, order(), key).expect(201)).id;
    const again = jsonBody<EventOrderCreated>(await add(id, order(), key).expect(201)).id;
    expect(again).toBe(first);
    expect(await ctx.prisma.eventOrder.count()).toBe(1);
  });

  it("se modifie : le retrait vide l'adresse ; se retire sans s'effacer", async () => {
    const id = await readyEvent();
    const orderId = await added(id);
    const path = `${ROUTE}/${id}/orders/${orderId}`;
    await admin()
      .put(path)
      .send(order({ fulfillment: PICKUP, time: null }))
      .expect(204);
    const where = { id: orderId };
    expect(await ctx.prisma.eventOrder.findUniqueOrThrow({ where })).toMatchObject({
      method: "pickup",
      pickupName: "Labo",
      deliveryAddress: null,
      serviceTime: null,
      updatedBy: E2E_STAFF_ID,
    });

    await admin().delete(path).expect(204);
    await admin().delete(path).expect(204);
    expect((await detail(id)).orders).toEqual([]);
    expect((await ctx.prisma.eventOrder.findUniqueOrThrow({ where })).archivedAt).not.toBeNull();
    await admin().put(path).send(order()).expect(404);
  });

  it("deux ajouts simultanés passent tous les deux", async () => {
    const id = await readyEvent();
    await Promise.all([added(id, { name: "Un" }), added(id, { name: "Deux" })]);
    expect((await detail(id)).orders).toHaveLength(2);
  });

  it("refuse sans client, hors des jours, sur un point archivé ou un événement archivé", async () => {
    const bare = await add(await createEvent(ctx), order()).expect(409);
    expect(refusalCode(bare)).toBe("events.order.customer_missing");

    const id = await readyEvent();
    const outside = await add(id, order({ day: serviceDay(12) })).expect(409);
    expect(refusalCode(outside)).toBe("events.order.day_outside");
    await add(id, order({ time: "25:00" })).expect(400);
    await ctx.prisma.site.update({
      where: { id: POINT },
      data: { archivedAt: new Date(daysAgo(1)) },
    });
    const closed = await add(id, order({ fulfillment: PICKUP })).expect(404);
    expect(refusalCode(closed)).toBe("events.order.pickup_point_not_found");
    await admin().delete(`${ROUTE}/${id}`).expect(204);
    await add(id, order()).expect(409);
    expect(await ctx.prisma.eventOrder.count()).toBe(0);
  });

  it("un lecteur des événements n'en ajoute pas", async () => {
    const id = await readyEvent();
    await admin().post("/admin/staff-roles").send(READER_ROLE).expect(201);
    const reader = await staffWithRole(ctx, "lecteur", READER_ROLE.key);
    await add(id, order(), freshIntent(), reader.agent).expect(403);
  });
});

describe("les jours de l'événement", () => {
  it("déplacé sans changer de durée, il emmène commandes et fiches", async () => {
    const id = await readyEvent();
    await added(id, { day: SECOND });
    await deposit(id, "jour1.pdf");
    await deposit(id, "jour2.pdf", SECOND);

    await admin()
      .patch(`${ROUTE}/${id}`)
      .send({ date: serviceDay(20) })
      .expect(204);

    const moved = await detail(id);
    expect([moved.date, moved.endDate]).toEqual([serviceDay(20), serviceDay(21)]);
    expect(moved.orders[0]?.day).toBe(serviceDay(21));
    expect(moved.functionSheets.map(({ day }) => day)).toEqual([serviceDay(20), serviceDay(21)]);
    expect(await printedOn(SECOND)).toEqual([]);
    expect(await printedOn(serviceDay(21))).toEqual(["jour2.pdf"]);
  });

  it("🔴 raccourci sur une commande, il se refuse et ne bouge pas", async () => {
    const id = await readyEvent();
    await added(id, { day: SECOND });
    const refused = await admin().patch(`${ROUTE}/${id}`).send({ endDate: FIRST }).expect(409);
    expect(refusalCode(refused)).toBe("events.period.leaves_out");
    expect((await detail(id)).endDate).toBe(SECOND);
  });

  it("refuse une fin avant le début, à la création comme à la modification", async () => {
    await admin()
      .post(ROUTE)
      .set(INTENT_KEY, freshIntent())
      .send({ name: "Salon", date: SECOND, endDate: FIRST })
      .expect(400);
    const id = await createEvent(ctx, SECOND);
    await admin().patch(`${ROUTE}/${id}`).send({ endDate: FIRST }).expect(400);
  });

  it("commencé hier et fini demain, il est encore à venir ; la fenêtre le retient", async () => {
    const running = await createEvent(ctx, serviceDay(-1), serviceDay(1));
    const later = await createEvent(ctx, serviceDay(5));
    const past = await createEvent(ctx, serviceDay(-4), serviceDay(-2));
    const ids = async (query: object) =>
      jsonBody<EventSummaryView[]>(await admin().get(ROUTE).query(query).expect(200)).map(
        (row) => row.id,
      );
    expect(await ids({})).toEqual([running, later, past]);
    expect(await ids({ from: serviceDay(0), to: serviceDay(0) })).toEqual([running]);
    expect(await ids({ to: serviceDay(-3) })).toEqual([past]);
  });
});

describe("le jour d'une fiche", () => {
  it("décide du dossier où elle s'imprime, et se change", async () => {
    const id = await createEvent(ctx, FIRST, SECOND);
    await deposit(id, "jour1.pdf");
    const second = await deposit(id, "jour2.pdf", SECOND);
    expect(await printedOn(FIRST)).toEqual(["jour1.pdf"]);
    expect(await printedOn(SECOND)).toEqual(["jour2.pdf"]);

    const path = `${ROUTE}/${id}/function-sheets/${second}`;
    await admin().patch(path).send({ day: FIRST }).expect(204);
    expect(await printedOn(FIRST)).toEqual(["jour1.pdf", "jour2.pdf"]);
    expect(await printedOn(SECOND)).toEqual([]);
    const refused = await admin()
      .patch(path)
      .send({ day: serviceDay(12) })
      .expect(409);
    expect(refusalCode(refused)).toBe("events.function_sheet.day_outside");
  });

  it("🔴 allonger l'événement par le début ne déplace pas une fiche sans jour en base", async () => {
    const id = await createEvent(ctx, SECOND);
    const sheet = await deposit(id, "seule.pdf");
    const where = { id: sheet };
    expect((await ctx.prisma.functionSheet.findUniqueOrThrow({ where })).serviceDay).toBeNull();

    await admin().patch(`${ROUTE}/${id}`).send({ date: FIRST, endDate: SECOND }).expect(204);

    expect(await printedOn(FIRST)).toEqual([]);
    expect(await printedOn(SECOND)).toEqual(["seule.pdf"]);
  });
});

describe("la base", () => {
  it("🔴 refuse une ligne incohérente, même écrite en direct", async () => {
    const id = await readyEvent();
    const where = { id: await added(id) };
    for (const [data, constraint] of [
      [{ method: "pickup" }, /event_order_fulfillment_shape/u],
      [{ pickupAddressId: POINT }, /event_order_fulfillment_shape/u],
      [{ serviceTime: "24:00" }, /event_order_time_shape/u],
      [{ name: " " }, /event_order_name_present/u],
    ] as const) {
      await expect(ctx.prisma.eventOrder.update({ where, data })).rejects.toThrow(constraint);
    }
    await expect(
      ctx.prisma.event.update({
        where: { id },
        data: { endDate: new Date(`${FIRST}T00:00:00Z`) },
      }),
    ).rejects.toThrow(/event_end_after_start/u);
  });
});
