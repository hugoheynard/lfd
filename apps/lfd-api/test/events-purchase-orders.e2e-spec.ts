/**
 * E2E **les bons de commande d'un événement**.
 *
 * Ce que seuls le vrai SQL et le vrai câblage prouvent :
 * - le contenu reste figé quand la ligne change, et le déclencheur le tient ;
 * - refermer puis émettre passe l'index partiel des bons en vigueur ;
 * - deux émissions simultanées ne font qu'un bon, deux événements deux numéros ;
 * - l'effacement vide les bons de toutes les versions, et se rejoue ;
 * - le mur `events:write`, et le bon d'un autre événement.
 *
 * Doublée : la signature du jeton staff.
 */
import { Buffer } from "node:buffer";

import type {
  EventDetailView,
  EventLinePayload,
  EventOrderCreated,
  EventOrderPayload,
  EventOrderView,
  EventPurchaseOrderIssued,
} from "@lfd/backoffice-contracts";

import { pdfPages } from "../src/platform/pdf/__tests__/pdf-text.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createEvent, createSupplier, seedCustomer, setOrganizer } from "./events-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const ROUTE = "/admin/events";
const ROY = { name: "Mme Roy", phone: "06 01 02 03 04", email: null } as const;
const READER_ROLE = {
  key: "lecteur-bons-evenement",
  label: "Lecteur des événements",
  grants: [{ resource: "events", action: "read" }],
} as const;
const ADDRESS = {
  label: "",
  ligne1: "12 rue des Pistes",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};
const BUFFET: EventOrderPayload = {
  name: "Buffet",
  day: serviceDay(10),
  time: "17:30",
  fulfillment: { method: "delivery", address: ADDRESS },
};

/** Un événement, une commande et la révision de ses lignes. */
interface Scene {
  readonly eventId: string;
  readonly orderId: string;
}

let ctx: E2eContext;
let kitchen: string;
let restaurant: string;
let scene: Scene;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  kitchen = await createSupplier(ctx, { name: "Cuisine", kind: "external", account: null });
  restaurant = await createSupplier(ctx, { name: "Restaurant", kind: "external", account: null });
  scene = await preparedEvent();
});

function admin() {
  return ctx.asSub(E2E_STAFF_SUB);
}

function pizzas(over: Partial<EventLinePayload> = {}): EventLinePayload {
  return {
    id: null,
    section: "Buffet",
    label: "Pizzas",
    sku: null,
    quantity: 4,
    unit: null,
    note: null,
    incomplete: false,
    supplierId: kitchen,
    ...over,
  };
}

async function preparedEvent(): Promise<Scene> {
  const eventId = await createEvent(ctx);
  await setOrganizer(ctx, eventId, restaurant);
  await admin().put(`${ROUTE}/${eventId}/contact`).send(ROY).expect(204);
  const added = await admin()
    .post(`${ROUTE}/${eventId}/orders`)
    .set(INTENT_KEY, freshIntent())
    .send(BUFFET)
    .expect(201);
  const prepared = { eventId, orderId: jsonBody<EventOrderCreated>(added).id };
  await setLines([pizzas()], 0, prepared);
  return prepared;
}

async function setLines(
  lines: readonly EventLinePayload[],
  expectedRevision: number,
  { eventId, orderId }: Scene = scene,
): Promise<void> {
  await admin()
    .put(`${ROUTE}/${eventId}/orders/${orderId}/lines`)
    .set(INTENT_KEY, freshIntent())
    .send({ expectedRevision, lines })
    .expect(204);
}

function reviseOrder(over: Partial<EventOrderPayload>) {
  return admin()
    .put(`${ROUTE}/${scene.eventId}/orders/${scene.orderId}`)
    .send({ ...BUFFET, ...over })
    .expect(204);
}

function issue(
  expectedLinesRevision: number,
  options: {
    readonly at?: Scene;
    readonly key?: string;
    readonly supplierId?: string;
    readonly agent?: ReturnType<typeof admin>;
  } = {},
) {
  const { at = scene, key = freshIntent(), supplierId = kitchen, agent = admin() } = options;
  return agent
    .post(`${ROUTE}/${at.eventId}/orders/${at.orderId}/purchase-orders`)
    .set(INTENT_KEY, key)
    .send({ supplierId, expectedLinesRevision });
}

async function issued(revision = 1, at = scene): Promise<string> {
  return jsonBody<EventPurchaseOrderIssued>(await issue(revision, { at }).expect(201)).id;
}

function cancel(id: string, agent = admin()) {
  return agent.post(`${ROUTE}/${scene.eventId}/purchase-orders/${id}/cancel`);
}

async function order({ eventId, orderId }: Scene = scene): Promise<EventOrderView> {
  const event = jsonBody<EventDetailView>(await admin().get(`${ROUTE}/${eventId}`).expect(200));
  const found = event.orders.find(({ id }) => id === orderId);
  if (found === undefined) {
    throw new Error("commande absente du détail");
  }
  return found;
}

/** Double la quantité de la ligne unique ; la révision passe de 1 à 2. */
async function eightyPizzas(): Promise<void> {
  const [line] = (await order()).lines;
  if (line === undefined) {
    throw new Error("une ligne attendue");
  }
  await setLines([pizzas({ id: line.id, quantity: 80 })], 1);
}

function codeOf(response: Parameters<typeof jsonBody>[0]): string {
  return jsonBody<{ code: string }>(response).code;
}

function pdf(id: string, eventId = scene.eventId, agent = admin()) {
  return agent
    .get(`${ROUTE}/${eventId}/purchase-orders/${id}/pdf`)
    .buffer(true)
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        callback(null, Buffer.concat(chunks));
      });
    });
}

async function pdfText(id: string): Promise<string> {
  const body: unknown = (await pdf(id).expect(200)).body;
  return pdfPages(Buffer.isBuffer(body) ? body : Buffer.alloc(0)).join("\n");
}

describe("émettre", () => {
  it("🔴 fige le contenu : la ligne modifiée après n'y entre pas, et le bon se dit en retard", async () => {
    const id = await issued();
    await eightyPizzas();
    expect((await order()).purchaseOrders).toMatchObject([
      {
        id,
        number: expect.stringMatching(/^BC-\d{4}-0001$/u) as string,
        version: 1,
        supplierName: "Cuisine",
        status: "issued",
        lineCount: 1,
        changes: [],
        pendingChanges: [{ kind: "changed", label: "Pizzas", from: "4 pièces", to: "80 pièces" }],
      },
    ]);
    const text = await pdfText(id);
    expect(text).toContain("4 pièces");
    expect(text).not.toContain("80 pièces");
    const row = await ctx.prisma.eventPurchaseOrder.findUniqueOrThrow({ where: { id } });
    expect(JSON.stringify(row.content)).not.toMatch(/Roy|Pistes/u);
    expect(row).toMatchObject({ recipientName: "Mme Roy", issuedBy: E2E_STAFF_ID });
  });

  it("une version 2 remplace la première, garde son numéro et dit ce qui change", async () => {
    const first = await issued();
    await eightyPizzas();
    const second = await issued(2);
    const [latest, former] = (await order()).purchaseOrders;
    expect(latest).toMatchObject({
      id: second,
      version: 2,
      number: former?.number,
      changes: [{ label: "Pizzas", from: "4 pièces", to: "80 pièces" }],
      pendingChanges: [],
    });
    expect(former).toMatchObject({ id: first, status: "replaced", pendingChanges: [] });
    expect(await pdfText(first)).toContain("REMPLACÉ PAR LA VERSION 2");
    expect(await pdfText(second)).toContain("80 pièces au lieu de 4 pièces");
    expect(codeOf(await cancel(first).expect(409))).toBe("events.purchase_order.replaced");
  });

  it("se télécharge sous son numéro, sans rester en cache", async () => {
    const id = await issued();
    const [bon] = (await order()).purchaseOrders;
    const response = await pdf(id).expect(200);
    expect(response.headers["content-type"]).toContain("application/pdf");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["content-disposition"]).toContain(`${bon?.number ?? "?"}-v1.pdf`);
  });

  it("🔴 deux émissions simultanées : une seule passe", async () => {
    const answers = await Promise.all([issue(1), issue(1)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    const refused = answers.find(({ status }) => status === 409);
    expect(refused && codeOf(refused)).toBe("events.purchase_order.unchanged");
    expect(await ctx.prisma.eventPurchaseOrder.count()).toBe(1);
  });

  it("deux événements qui émettent ensemble prennent deux numéros", async () => {
    const other = await preparedEvent();
    await Promise.all([issued(), issued(1, other)]);
    const rows = await ctx.prisma.eventPurchaseOrder.findMany({ orderBy: { number: "asc" } });
    expect(rows.map(({ number }) => number.slice(-4))).toEqual(["0001", "0002"]);
  });

  it("rejouée avec sa clé, rend le même bon", async () => {
    const key = freshIntent();
    const first = jsonBody<EventPurchaseOrderIssued>(await issue(1, { key }).expect(201));
    const again = jsonBody<EventPurchaseOrderIssued>(await issue(1, { key }).expect(201));
    expect(again).toEqual(first);
    expect(await ctx.prisma.eventPurchaseOrder.count()).toBe(1);
  });

  it("chaque refus nomme son cas, et n'écrit rien ni ne consomme de numéro", async () => {
    const [line] = (await order()).lines;
    if (line === undefined) {
      throw new Error("une ligne attendue");
    }
    expect(codeOf(await issue(0).expect(409))).toBe("events.purchase_order.outdated");
    expect(codeOf(await issue(1, { supplierId: "inconnu" }).expect(404))).toBe(
      "events.supplier.not_found",
    );
    await setLines([pizzas({ id: line.id, incomplete: true })], 1);
    const incomplete = await issue(2).expect(409);
    expect(codeOf(incomplete)).toBe("events.purchase_order.incomplete_lines");
    expect(incomplete.text).toContain("Pizzas");
    await setLines([pizzas({ id: line.id, supplierId: null })], 2);
    expect(codeOf(await issue(3).expect(409))).toBe("events.purchase_order.no_line");
    await setLines([pizzas({ id: line.id })], 3);
    await reviseOrder({ time: null });
    expect(codeOf(await issue(4).expect(409))).toBe("events.purchase_order.time_missing");
    await admin().delete(`${ROUTE}/${scene.eventId}`).expect(204);
    await issue(4).expect(409);
    expect(await ctx.prisma.eventPurchaseOrder.count()).toBe(0);
    expect(await ctx.prisma.eventPurchaseOrderCounter.count()).toBe(0);
  });
});

describe("annuler", () => {
  it("🔴 se rejoue, puis une version de plus reprend le numéro sans rouvrir l'annulée", async () => {
    const first = await issued();
    await cancel(first).expect(204);
    const closed = await ctx.prisma.eventPurchaseOrder.findUniqueOrThrow({ where: { id: first } });
    await cancel(first).expect(204);
    expect(await pdfText(first)).toContain("ANNULÉ");

    const second = await issued();
    const [latest, former] = (await order()).purchaseOrders;
    expect(latest).toMatchObject({ id: second, version: 2, status: "issued", changes: [] });
    expect(former).toMatchObject({ id: first, number: latest?.number, status: "cancelled" });
    expect(await ctx.prisma.eventPurchaseOrder.findUniqueOrThrow({ where: { id: first } })).toEqual(
      closed,
    );
  });

  it("un bon en vigueur retient sa commande, pas l'archivage de l'événement", async () => {
    const id = await issued();
    const path = `${ROUTE}/${scene.eventId}/orders/${scene.orderId}`;
    const refused = await admin().delete(path).expect(409);
    expect(codeOf(refused)).toBe("events.order.purchase_order_in_force");
    expect(refused.text).toMatch(/BC-\d{4}-0001 \(Cuisine\)/u);
    await cancel(id).expect(204);
    await admin().delete(path).expect(204);

    scene = await preparedEvent();
    const kept = await issued();
    await admin().delete(`${ROUTE}/${scene.eventId}`).expect(204);
    await cancel(kept).expect(204);
  });
});

describe("la personne livrée", () => {
  it("🔴 s'efface de toutes les versions, et le geste se rejoue après une émission", async () => {
    const first = await issued();
    await eightyPizzas();
    const second = await issued(2);
    const remove = () => admin().delete(`${ROUTE}/${scene.eventId}/contact`).expect(204);
    await remove();
    const erased = await ctx.prisma.eventPurchaseOrder.findMany({ orderBy: { version: "asc" } });
    expect(erased).toHaveLength(2);
    for (const row of erased) {
      expect(row).toMatchObject({
        recipientName: null,
        recipientPhone: null,
        deliveryAddress: null,
      });
      expect(row.recipientErasedAt).not.toBeNull();
    }
    await remove();
    expect(await ctx.prisma.eventPurchaseOrder.findMany({ orderBy: { version: "asc" } })).toEqual(
      erased,
    );

    expect((await order()).purchaseOrders[0]?.pendingChanges).toEqual([]);
    for (const id of [first, second]) {
      const text = await pdfText(id);
      expect(text).toContain("coordonnées effacées");
      expect(text).not.toMatch(/Roy|Pistes/u);
    }
  });

  it("🔴 l'adresse d'une version émise après l'effacement s'efface à son tour, archivé compris", async () => {
    await issued();
    await admin().delete(`${ROUTE}/${scene.eventId}/contact`).expect(204);
    await reviseOrder({});
    await eightyPizzas();
    const second = await issued(2);
    const where = { id: second };
    const before = await ctx.prisma.eventPurchaseOrder.findUniqueOrThrow({ where });
    expect(before).toMatchObject({ recipientName: null, deliveryAddress: ADDRESS });
    await admin().delete(`${ROUTE}/${scene.eventId}`).expect(204);
    await admin().delete(`${ROUTE}/${scene.eventId}/contact`).expect(204);
    const after = await ctx.prisma.eventPurchaseOrder.findUniqueOrThrow({ where });
    expect(after.deliveryAddress).toBeNull();
  });

  it("un client enregistré qui la remplace l'efface, et le bon demande une version de plus", async () => {
    const id = await issued();
    const who = await seedCustomer(ctx);
    await admin()
      .put(`${ROUTE}/${scene.eventId}/order-terms`)
      .send({ ...who, settlement: "transfer", deposit: null })
      .expect(204);
    const row = await ctx.prisma.eventPurchaseOrder.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ recipientName: null, deliveryAddress: null });
    expect((await order()).purchaseOrders[0]?.pendingChanges).toEqual([
      { kind: "changed", label: "Destinataire modifié", from: null, to: null },
    ]);
  });

  it("l'adresse modifiée se dit sans se répéter", async () => {
    await issued();
    await reviseOrder({
      fulfillment: { method: "delivery", address: { ...ADDRESS, ligne1: "3 rue Neuve" } },
    });
    const [bon] = (await order()).purchaseOrders;
    expect(bon?.pendingChanges).toEqual([
      { kind: "changed", label: "Adresse modifiée", from: null, to: null },
    ]);
  });
});

describe("les murs", () => {
  it("🔴 le déclencheur refuse d'effacer, de modifier, de rouvrir ou de renommer", async () => {
    const id = await issued();
    const where = { id };
    const { eventPurchaseOrder: bons } = ctx.prisma;
    await expect(bons.delete({ where })).rejects.toThrow(/ne s'efface pas/u);
    await expect(bons.update({ where, data: { number: "BC-2000-0001" } })).rejects.toThrow(
      /ne se modifie pas/u,
    );
    await expect(bons.update({ where, data: { content: {} } })).rejects.toThrow(
      /ne se modifie pas/u,
    );
    await expect(bons.update({ where, data: { recipientName: "Autre" } })).rejects.toThrow(
      /ne peut que s'effacer/u,
    );
    await cancel(id).expect(204);
    await expect(
      bons.update({ where, data: { status: "issued", closedAt: null, closedBy: null } }),
    ).rejects.toThrow(/ne se rouvre pas/u);
  });

  it("🔴 le bon d'un autre événement ne se lit ni ne s'annule (404)", async () => {
    const other = await preparedEvent();
    const theirs = await issued(1, other);
    const read = await admin()
      .get(`${ROUTE}/${scene.eventId}/purchase-orders/${theirs}/pdf`)
      .expect(404);
    expect(codeOf(read)).toBe("events.purchase_order.not_found");
    await cancel(theirs).expect(404);
    expect((await order(other)).purchaseOrders[0]?.status).toBe("issued");
  });

  it("un lecteur des événements télécharge, mais n'émet ni n'annule (403)", async () => {
    const id = await issued();
    await admin().post("/admin/staff-roles").send(READER_ROLE).expect(201);
    const { agent } = await staffWithRole(ctx, "lecteur", READER_ROLE.key);
    await pdf(id, scene.eventId, agent).expect(200);
    await issue(1, { agent }).expect(403);
    await cancel(id, agent).expect(403);
  });

  it("la planche des documents sert le bon d'exemple, sans rien écrire", async () => {
    const response = await admin()
      .get("/admin/document-specimens/event-purchase-order.pdf")
      .expect(200);
    expect(response.headers["content-type"]).toContain("application/pdf");
    expect(await ctx.prisma.eventPurchaseOrder.count()).toBe(0);
  });
});
