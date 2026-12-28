/**
 * E2E **le client sans compte d'un événement**.
 *
 * Ce que seul le vrai SQL prouve : l'exclusion efface vraiment la ligne de
 * l'autre table, les deux lignes présentes ensemble se relisent, les `CHECK`
 * refusent une ligne incohérente écrite en direct, et le mur `events:write`.
 *
 * Doublée : la signature du jeton staff.
 */
import type { EventDetailView, SetEventContactPayload } from "@lfd/backoffice-contracts";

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
import { createEvent, seedCustomer } from "./events-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const ROUTE = "/admin/events";
const ROY = { name: "Mme Roy", phone: "06 01 02 03 04", email: "roy@exemple.fr" } as const;
const READER_ROLE = {
  key: "lecteur-contact-evenement",
  label: "Lecteur des événements",
  grants: [{ resource: "events", action: "read" }],
} as const;

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function admin() {
  return ctx.asSub(E2E_STAFF_SUB);
}

function put(eventId: string, payload: SetEventContactPayload = ROY, agent = admin()) {
  return agent.put(`${ROUTE}/${eventId}/contact`).send(payload);
}

async function putTerms(eventId: string) {
  const who = await seedCustomer(ctx);
  await admin()
    .put(`${ROUTE}/${eventId}/order-terms`)
    .send({ ...who, settlement: "transfer", deposit: null })
    .expect(204);
}

async function detail(eventId: string): Promise<EventDetailView> {
  return jsonBody<EventDetailView>(await admin().get(`${ROUTE}/${eventId}`).expect(200));
}

function codeOf(response: Parameters<typeof jsonBody>[0]): string {
  return jsonBody<{ code: string }>(response).code;
}

function addOrder(eventId: string) {
  return admin()
    .post(`${ROUTE}/${eventId}/orders`)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: "Buffet",
      day: serviceDay(10),
      time: "17:30",
      fulfillment: {
        method: "delivery",
        address: {
          label: "",
          ligne1: "12 rue des Pistes",
          ligne2: "",
          codePostal: "73150",
          ville: "Val d'Isère",
          pays: "France",
        },
      },
    });
}

describe("le client sans compte", () => {
  it("se note, suffit pour une commande, et s'efface en la gardant", async () => {
    const id = await createEvent(ctx);
    await put(id, { ...ROY, phone: "  " }).expect(204);
    expect((await detail(id)).contact).toEqual({ ...ROY, phone: null });
    expect((await ctx.prisma.eventContact.findFirstOrThrow()).updatedBy).toBe(E2E_STAFF_ID);
    await addOrder(id).expect(201);

    await admin().delete(`${ROUTE}/${id}/contact`).expect(204);
    await admin().delete(`${ROUTE}/${id}/contact`).expect(204);
    expect(await ctx.prisma.eventContact.count()).toBe(0);
    expect(await detail(id)).toMatchObject({ contact: null, orders: [{ name: "Buffet" }] });
    expect(codeOf(await addOrder(id).expect(409))).toBe("events.order.customer_missing");
  });

  it("🔴 poser l'un efface la ligne de l'autre, dans les deux sens", async () => {
    const id = await createEvent(ctx);
    await putTerms(id);
    await put(id).expect(204);
    expect(await ctx.prisma.eventOrderTerms.count()).toBe(0);
    expect(await detail(id)).toMatchObject({ orderTerms: null, contact: ROY });

    await putTerms(id);
    expect(await ctx.prisma.eventContact.count()).toBe(0);
    expect((await detail(id)).contact).toBeNull();
  });

  it("les deux lignes présentes se servent ensemble, et le prochain geste tranche", async () => {
    const id = await createEvent(ctx);
    await putTerms(id);
    // Ce que laisse une version antérieure de l'API pendant une bascule.
    await ctx.prisma.eventContact.create({
      data: { eventId: id, ...ROY, updatedBy: E2E_STAFF_ID, updatedAt: new Date() },
    });
    const both = await detail(id);
    expect([both.contact, both.orderTerms]).not.toContain(null);
    await admin().patch(`${ROUTE}/${id}`).send({ name: "Réveillon" }).expect(204);
    expect(await ctx.prisma.eventContact.count()).toBe(1);

    await admin().delete(`${ROUTE}/${id}/contact`).expect(204);
    expect(await detail(id)).toMatchObject({
      contact: null,
      orderTerms: { settlement: "transfer" },
    });
  });

  it("s'efface d'un événement archivé, où il ne se note plus", async () => {
    const id = await createEvent(ctx);
    await put(id).expect(204);
    await admin().delete(`${ROUTE}/${id}`).expect(204);
    await put(id).expect(409);
    await admin().delete(`${ROUTE}/${id}/contact`).expect(204);
    expect(await ctx.prisma.eventContact.count()).toBe(0);
  });
});

describe("les refus", () => {
  it("un devis rattaché", async () => {
    const id = await createEvent(ctx);
    await putTerms(id);
    // Le rattachement a sa suite (`events-quote`) : ici, seul le refus compte.
    await ctx.prisma.event.update({ where: { id }, data: { quoteId: "devis" } });
    expect(codeOf(await put(id).expect(409))).toBe("events.quote.linked");
    expect(await ctx.prisma.eventOrderTerms.count()).toBe(1);
    expect(await ctx.prisma.eventContact.count()).toBe(0);
  });

  it("un événement interne, dans les deux ordres", async () => {
    const internal = await createEvent(ctx);
    await admin().patch(`${ROUTE}/${internal}`).send({ kind: "internal" }).expect(204);
    expect(codeOf(await put(internal).expect(409))).toBe("events.contact.internal");

    const noted = await createEvent(ctx);
    await put(noted).expect(204);
    const refused = await admin().patch(`${ROUTE}/${noted}`).send({ kind: "internal" }).expect(409);
    expect(codeOf(refused)).toBe("events.kind.contact_for_internal");
  });

  it("un nom vide, un e-mail mal formé (400), un événement inconnu (404)", async () => {
    const id = await createEvent(ctx);
    await put(id, { ...ROY, name: " " }).expect(400);
    const response = await put(id, { ...ROY, email: "roy@" }).expect(400);
    expect(response.text).not.toContain("roy@");
    await put("inconnu").expect(404);
    await admin().delete(`${ROUTE}/inconnu/contact`).expect(404);
  });

  it("un lecteur des événements ne note ni n'efface (403)", async () => {
    const id = await createEvent(ctx);
    await put(id).expect(204);
    await admin().post("/admin/staff-roles").send(READER_ROLE).expect(201);
    const reader = await staffWithRole(ctx, "lecteur", READER_ROLE.key);
    await put(id, ROY, reader.agent).expect(403);
    await reader.agent.delete(`${ROUTE}/${id}/contact`).expect(403);
    expect(await ctx.prisma.eventContact.count()).toBe(1);
  });

  it("🔴 la base refuse un nom ou un champ blanc écrit en direct", async () => {
    const id = await createEvent(ctx);
    await put(id).expect(204);
    const where = { eventId: id };
    await expect(ctx.prisma.eventContact.update({ where, data: { name: " " } })).rejects.toThrow(
      /event_contact_name_present/u,
    );
    await expect(ctx.prisma.eventContact.update({ where, data: { phone: " " } })).rejects.toThrow(
      /event_contact_no_blank/u,
    );
  });
});
