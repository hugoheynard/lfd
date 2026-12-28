/**
 * E2E **l'organisateur d'un événement et l'adresse effacée**.
 *
 * Ce que seuls le vrai SQL et le vrai câblage prouvent :
 * - l'organisateur s'écrit seul, se sert sous son nom d'aujourd'hui, et ses refus ;
 * - changer ou renommer l'organisateur met un bon en retard ;
 * - un bon figé sans organisateur se relit ;
 * - l'effacement vide l'adresse des commandes, retirées et archivées comprises ;
 * - le `CHECK` de l'acheminement, et le mur `events:write`.
 *
 * Doublée : la signature du jeton staff.
 */
import { Buffer } from "node:buffer";

import type {
  EventDetailView,
  EventOrderCreated,
  EventOrderPayload,
  EventPurchaseOrderIssued,
} from "@lfd/backoffice-contracts";

import { pdfPages } from "../src/platform/pdf/__tests__/pdf-text.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createEvent, createSupplier, seedCustomer, setOrganizer } from "./events-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { seedPickupPoint } from "./promotion-fixtures.js";

const ROUTE = "/admin/events";
const POINT = "pk_organizer";
const SUPPLIERS = "/admin/event-suppliers";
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
const READER_ROLE = {
  key: "lecteur-organisateur",
  label: "Lecteur des événements",
  grants: [{ resource: "events", action: "read" }],
} as const;

let ctx: E2eContext;
let hotel: string;
let workshop: string;
let eventId: string;
let orderId: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  hotel = await createSupplier(ctx, { name: "Hôtel", kind: "external", account: null });
  workshop = await createSupplier(ctx, { name: "Atelier", kind: "workshop", account: null });
  eventId = await createEvent(ctx);
  await admin()
    .put(`${ROUTE}/${eventId}/contact`)
    .send({ name: "Mme Roy", phone: null, email: null })
    .expect(204);
  orderId = await addOrder();
  await setLines(0);
});

function admin() {
  return ctx.asSub(E2E_STAFF_SUB);
}

async function addOrder(): Promise<string> {
  const added = await admin()
    .post(`${ROUTE}/${eventId}/orders`)
    .set(INTENT_KEY, freshIntent())
    .send(BUFFET)
    .expect(201);
  return jsonBody<EventOrderCreated>(added).id;
}

/** Une ligne pour l'atelier, une pour l'hôtel ; la révision avance d'un. */
async function setLines(expectedRevision: number): Promise<void> {
  const lines = [workshop, hotel].map((supplierId) => ({
    id: null,
    section: null,
    label: "Plateau",
    sku: null,
    quantity: 2,
    unit: null,
    note: null,
    incomplete: false,
    supplierId,
  }));
  await admin()
    .put(`${ROUTE}/${eventId}/orders/${orderId}/lines`)
    .set(INTENT_KEY, freshIntent())
    .send({ expectedRevision, lines })
    .expect(204);
}

function patchOrganizer(organizerId: string | null, agent = admin()) {
  return agent.patch(`${ROUTE}/${eventId}`).send({ organizerId });
}

const renameHotel = () =>
  admin().put(`${SUPPLIERS}/${hotel}`).send({ name: "Grand hôtel", account: null }).expect(204);

function issue(supplierId: string, expectedLinesRevision = 1) {
  return admin()
    .post(`${ROUTE}/${eventId}/orders/${orderId}/purchase-orders`)
    .set(INTENT_KEY, freshIntent())
    .send({ supplierId, expectedLinesRevision });
}

async function issued(supplierId: string): Promise<string> {
  return jsonBody<EventPurchaseOrderIssued>(await issue(supplierId).expect(201)).id;
}

const eraseContact = () => admin().delete(`${ROUTE}/${eventId}/contact`).expect(204);

const reviseOrder = (over: Partial<EventOrderPayload> = {}) =>
  admin()
    .put(`${ROUTE}/${eventId}/orders/${orderId}`)
    .send({ ...BUFFET, ...over })
    .expect(204);

async function detail(): Promise<EventDetailView> {
  return jsonBody<EventDetailView>(await admin().get(`${ROUTE}/${eventId}`).expect(200));
}

/** Ce qui met en retard le bon le plus récent. */
async function pendingLabels(): Promise<readonly string[] | undefined> {
  return (await detail()).orders[0]?.purchaseOrders[0]?.pendingChanges.map(({ label }) => label);
}

const orderRow = (id = orderId) => ctx.prisma.eventOrder.findUniqueOrThrow({ where: { id } });

function codeOf(response: Parameters<typeof jsonBody>[0]): string {
  return jsonBody<{ code: string }>(response).code;
}

async function pdfOf(id: string): Promise<Buffer> {
  const response = await admin()
    .get(`${ROUTE}/${eventId}/purchase-orders/${id}/pdf`)
    .buffer(true)
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        callback(null, Buffer.concat(chunks));
      });
    })
    .expect(200);
  const body: unknown = response.body;
  return Buffer.isBuffer(body) ? body : Buffer.alloc(0);
}

describe("l'organisateur", () => {
  it("se choisit, se sert sous son nom d'aujourd'hui, et se retire", async () => {
    expect((await detail()).organizer).toBeNull();
    await patchOrganizer(hotel).expect(204);
    await renameHotel();
    expect((await detail()).organizer).toEqual({ id: hotel, name: "Grand hôtel" });
    await admin().patch(`${ROUTE}/${eventId}`).send({ name: "Gala" }).expect(204);
    expect((await detail()).organizer?.id).toBe(hotel);
    await patchOrganizer(null).expect(204);
    expect((await detail()).organizer).toBeNull();
  });

  it("🔴 archivé il ne se choisit plus, mais celui qui l'est déjà reste", async () => {
    await patchOrganizer(hotel).expect(204);
    await admin().delete(`${SUPPLIERS}/${hotel}`).expect(204);
    await patchOrganizer(hotel).expect(204);
    expect((await detail()).organizer?.id).toBe(hotel);
    await patchOrganizer(null).expect(204);
    expect(codeOf(await patchOrganizer(hotel).expect(409))).toBe("events.organizer.archived");
  });

  it("refuse un inconnu (404), un événement archivé (409) et un lecteur (403)", async () => {
    expect(codeOf(await patchOrganizer("inconnu").expect(404))).toBe("events.supplier.not_found");
    await admin().post("/admin/staff-roles").send(READER_ROLE).expect(201);
    const { agent } = await staffWithRole(ctx, "lecteur", READER_ROLE.key);
    await patchOrganizer(hotel, agent).expect(403);
    await admin().delete(`${ROUTE}/${eventId}`).expect(204);
    expect(codeOf(await patchOrganizer(hotel).expect(409))).toBe("events.archived");
    expect((await detail()).organizer).toBeNull();
  });
});

describe("sur le bon", () => {
  it("🔴 il est exigé, nommé et figé ; le logo ne va qu'à l'atelier", async () => {
    const refused = await issue(workshop).expect(409);
    expect(codeOf(refused)).toBe("events.purchase_order.organizer_missing");
    expect(await ctx.prisma.eventPurchaseOrderCounter.count()).toBe(0);
    await setOrganizer(ctx, eventId, hotel);

    const ours = await pdfOf(await issued(workshop));
    // L'hôtel organise et fournit à la fois.
    const theirs = await pdfOf(await issued(hotel));
    for (const pdf of [ours, theirs]) {
      expect(pdfPages(pdf).join(" ")).toMatch(/COMMANDÉ PAR[\s\S]*Hôtel/u);
    }
    expect(ours.toString("latin1")).toContain("/Subtype /Image");
    expect(theirs.toString("latin1")).not.toContain("/Subtype /Image");
  });

  it("en changer ou le renommer met le bon en retard", async () => {
    await setOrganizer(ctx, eventId, hotel);
    await issued(workshop);
    expect(await pendingLabels()).toEqual([]);
    await renameHotel();
    expect(await pendingLabels()).toEqual(["Commandé par"]);
    await setOrganizer(ctx, eventId, workshop);
    expect((await detail()).orders[0]?.purchaseOrders[0]?.pendingChanges).toEqual([
      { kind: "changed", label: "Commandé par", from: "Hôtel", to: "Atelier" },
    ]);
    await issue(workshop).expect(201);
    expect(await pendingLabels()).toEqual([]);
  });

  it("🔴 un bon figé sans organisateur se relit, et se dit en retard", async () => {
    await setOrganizer(ctx, eventId, hotel);
    const id = await issued(workshop);
    const row = await ctx.prisma.eventPurchaseOrder.findUniqueOrThrow({ where: { id } });
    const { organizerName, ...former } = row.content as Record<string, string>;
    expect(organizerName).toBe("Hôtel");
    // Une version de plus écrite comme avant l'organisateur : le contenu ne se modifie pas.
    await admin().post(`${ROUTE}/${eventId}/purchase-orders/${id}/cancel`).expect(204);
    await ctx.prisma.eventPurchaseOrder.create({
      data: {
        id: "bon-ancien",
        orderId,
        supplierId: workshop,
        number: row.number,
        version: 2,
        status: "issued",
        content: former,
        deliveryAddress: ADDRESS,
        recipientName: "Mme Roy",
        issuedBy: row.issuedBy,
        issuedAt: row.issuedAt,
      },
    });
    expect(await pendingLabels()).toEqual(["Commandé par"]);
    expect(pdfPages(await pdfOf("bon-ancien")).join(" ")).not.toContain("COMMANDÉ PAR");
  });
});

describe("l'adresse effacée avec le client", () => {
  it("🔴 part des commandes, retirées comprises, même d'un événement archivé, et se rejoue", async () => {
    const retired = await addOrder();
    await admin().delete(`${ROUTE}/${eventId}/orders/${retired}`).expect(204);
    await admin().delete(`${ROUTE}/${eventId}`).expect(204);
    await eraseContact();
    const erased = [await orderRow(), await orderRow(retired)];
    for (const row of erased) {
      expect(row.deliveryAddress).toBeNull();
      expect(row.addressErasedAt).not.toBeNull();
    }
    await eraseContact();
    expect([await orderRow(), await orderRow(retired)]).toEqual(erased);
    expect((await detail()).orders[0]?.fulfillment).toEqual({ method: "delivery", address: null });
  });

  it("🔴 la commande reçoit des lignes et se retire ; un bon attend l'adresse ressaisie", async () => {
    await setOrganizer(ctx, eventId, hotel);
    const first = await issued(workshop);
    await eraseContact();
    expect(await pendingLabels()).toEqual([]);
    const refused = await issue(workshop).expect(409);
    expect(codeOf(refused)).toBe("events.purchase_order.address_erased");
    expect(refused.text).not.toContain("Pistes");

    await reviseOrder();
    expect(await orderRow()).toMatchObject({ deliveryAddress: ADDRESS, addressErasedAt: null });
    expect(await pendingLabels()).toEqual(["Adresse modifiée"]);
    const second = await issued(workshop);
    expect(pdfPages(await pdfOf(second)).join(" ")).toContain("12 rue des Pistes");

    await eraseContact();
    await setLines(1);
    for (const id of [second, first]) {
      const cancelled = admin().post(`${ROUTE}/${eventId}/purchase-orders/${id}/cancel`);
      await cancelled.expect(id === second ? 204 : 409);
    }
    await admin().delete(`${ROUTE}/${eventId}/orders/${orderId}`).expect(204);
    expect((await orderRow()).archivedAt).not.toBeNull();
  });

  it("un client enregistré qui le remplace garde l'adresse en vigueur, pas la retirée", async () => {
    const retired = await addOrder();
    await admin().delete(`${ROUTE}/${eventId}/orders/${retired}`).expect(204);
    const who = await seedCustomer(ctx);
    await admin()
      .put(`${ROUTE}/${eventId}/order-terms`)
      .send({ ...who, settlement: "transfer", deposit: null })
      .expect(204);
    expect(await orderRow()).toMatchObject({ deliveryAddress: ADDRESS, addressErasedAt: null });
    expect((await orderRow(retired)).deliveryAddress).toBeNull();
  });

  it("🔴 effacé à côté d'un client enregistré, les bons se vident, l'adresse en vigueur reste", async () => {
    await setOrganizer(ctx, eventId, hotel);
    const bon = await issued(workshop);
    const retired = await addOrder();
    await admin().delete(`${ROUTE}/${eventId}/orders/${retired}`).expect(204);
    const who = await seedCustomer(ctx);
    // Ce que laisse une version antérieure de l'API : des termes à côté du contact.
    await ctx.prisma.eventOrderTerms.create({
      data: {
        eventId,
        ...who,
        companyName: "OTVI SAS",
        buyerName: "Camille Durand",
        settlement: "transfer",
        updatedBy: "staff",
        updatedAt: new Date(),
      },
    });
    await eraseContact();
    await eraseContact();
    expect(await detail()).toMatchObject({ contact: null, orderTerms: { settlement: "transfer" } });
    expect(await orderRow()).toMatchObject({ deliveryAddress: ADDRESS, addressErasedAt: null });
    expect((await orderRow(retired)).deliveryAddress).toBeNull();
    const row = await ctx.prisma.eventPurchaseOrder.findUniqueOrThrow({ where: { id: bon } });
    expect(row).toMatchObject({ recipientName: null, deliveryAddress: null });
    expect(await pendingLabels()).toEqual(["Destinataire modifié"]);
  });

  it("🔴 passer d'une livraison effacée à un retrait vide aussi l'instant d'effacement", async () => {
    await eraseContact();
    await seedPickupPoint(ctx, POINT, "Labo");
    await reviseOrder({ fulfillment: { method: "pickup", pickupAddressId: POINT } });
    expect(await orderRow()).toMatchObject({
      method: "pickup",
      deliveryAddress: null,
      addressErasedAt: null,
    });
  });

  it("🔴 la base refuse une livraison sans adresse ni effacement, ou avec les deux", async () => {
    const where = { id: orderId };
    const shape = /event_order_fulfillment_shape/u;
    const at = new Date();
    await expect(
      ctx.prisma.eventOrder.update({ where, data: { addressErasedAt: at } }),
    ).rejects.toThrow(shape);
    await eraseContact();
    await expect(
      ctx.prisma.eventOrder.update({ where, data: { addressErasedAt: null } }),
    ).rejects.toThrow(shape);
  });
});
