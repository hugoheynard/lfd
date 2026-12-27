/**
 * E2E des **relances** (`GET /admin/order-reminders`).
 *
 * Ce que seul le vrai serveur prouve : le contact écrit par la vraie route est
 * relu du journal et rapproché des vraies commandes ; une commande annulée ne
 * compte pas ; les sous-comptes sont là ; le droit des fiches garde la liste.
 */
import type { OrderReminderRowView, OrderRemindersView } from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { LATEST_DELIVERY_FULFILLMENT } from "./delivery-deadline-fixture.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createCompany, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

const TOMORROW = serviceDay(1);

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

async function read(): Promise<OrderRemindersView> {
  const res = await ctx
    .asSub(E2E_STAFF_SUB)
    .get(`/admin/order-reminders?date=${TOMORROW}`)
    .expect(200);
  return jsonBody<OrderRemindersView>(res);
}

async function rowOf(companyId: string): Promise<OrderReminderRowView> {
  const row = (await read()).rows.find((candidate) => candidate.companyId === companyId);
  if (row === undefined) {
    throw new Error(`compte ${companyId} absent des relances`);
  }
  return row;
}

async function call(companyId: string): Promise<void> {
  await ctx
    .asSub(E2E_STAFF_SUB)
    .post(`/admin/companies/${companyId}/noted-contacts`)
    .set(INTENT_KEY, freshIntent())
    .send({ mode: "phone", date: serviceDay(0) })
    .expect(201);
}

let orderSeq = 0;

/** Une commande écrite par Prisma, comme `admin-sales-oversight-steps`. */
async function ordered(
  companyId: string,
  over: {
    readonly day?: string;
    readonly placedAt?: string;
    readonly byStaff?: boolean;
    readonly status?: "placed" | "cancelled";
    readonly offer?: "tasting" | "in_house";
  } = {},
): Promise<string> {
  orderSeq += 1;
  const buyer = await createUser(ctx.prisma, { auth0Sub: `relance-buyer-${String(orderSeq)}` });
  const order = await ctx.prisma.order.create({
    data: {
      vatMethod: "line_ht",
      orderNumber: `ORD-${String(910_000 + orderSeq)}`,
      companyId,
      billedCompanyId: companyId,
      placedByUserId: buyer.id,
      placedByStaffId: over.byStaff === true ? E2E_STAFF_ID : null,
      requestedDeliveryDate: new Date(`${over.day ?? TOMORROW}T00:00:00.000Z`),
      subtotalCents: 1_000,
      vatCents: 55,
      totalCents: 1_055,
      ...(over.offer === undefined ? {} : offeredAs(over.offer)),
      status: over.status ?? "placed",
      paymentStatus: "not_required",
      fulfillment: LATEST_DELIVERY_FULFILLMENT,
      createdAt: over.placedAt === undefined ? new Date() : new Date(over.placedAt),
    },
  });
  return order.id;
}

/** Une commande offerte : total nul, sa valeur gardée à part (`orders_offer_together`). */
function offeredAs(offerNature: "tasting" | "in_house") {
  return {
    offerNature,
    offerNote: "Dégustation",
    offerNotifiesCustomer: false,
    offeredTotalCents: 1_055,
    offeredVatCents: 55,
    offeredVatShares: [],
    subtotalCents: 0,
    vatCents: 0,
    totalCents: 0,
  };
}

/**
 * L'échéance de demain d'un panier hebdomadaire, écrite par Prisma : la route du
 * client ne sait pas ouvrir une échéance déjà refusée.
 */
async function occurrence(
  companyId: string,
  over: { readonly status?: "active" | "paused"; readonly refusal?: string } = {},
): Promise<void> {
  const now = new Date();
  const refused = over.refusal !== undefined;
  await ctx.prisma.basket.create({
    data: {
      id: `panier-${companyId}`,
      buyerUserId: "acheteur",
      companyId,
      cadence: "weekly",
      status: over.status ?? "active",
      startDate: new Date(`${TOMORROW}T00:00:00.000Z`),
      fulfillmentMethod: "pickup",
      requestedWindow: { start: "07:00", end: "08:00" },
      salesTermsKey: "sales-terms-pro",
      salesTermsRevision: 1,
      createdAt: now,
      updatedAt: now,
      occurrences: {
        create: {
          id: `echeance-${companyId}`,
          serviceDay: new Date(`${TOMORROW}T00:00:00.000Z`),
          placeOn: new Date(`${serviceDay(-6)}T00:00:00.000Z`),
          state: refused ? "refused" : "planned",
          cause: refused ? "unavailable_sku" : null,
          reason: over.refusal ?? null,
          settledAt: refused ? now : null,
          createdAt: now,
          updatedAt: now,
        },
      },
    },
  });
}

describe("GET /admin/order-reminders", () => {
  it("distingue jamais commandé, rien pour demain, et commandé pour demain", async () => {
    const never = await createCompany(ctx.prisma, { raisonSociale: "Jamais" });
    const missing = await createCompany(ctx.prisma, { raisonSociale: "Manque" });
    const done = await createCompany(ctx.prisma, { raisonSociale: "Servi" });
    await ordered(missing.id, { day: serviceDay(-3), placedAt: daysAgo(4) });
    await ordered(done.id);

    expect(await rowOf(never.id)).toMatchObject({ lastOrderAt: null, orderedForDay: false });
    const missingRow = await rowOf(missing.id);
    expect(missingRow.lastOrderAt).not.toBeNull();
    expect(missingRow.orderedForDay).toBe(false);
    expect(await rowOf(done.id)).toMatchObject({ orderedForDay: true, lastContact: null });
  });

  it("dit si la commande qui suit l'appel vient du client ou de l'équipe", async () => {
    const byClient = await createCompany(ctx.prisma);
    const byTeam = await createCompany(ctx.prisma);
    await call(byClient.id);
    await call(byTeam.id);
    expect((await rowOf(byClient.id)).orderAfterContact).toBeNull();

    const clientOrder = await ordered(byClient.id);
    const teamOrder = await ordered(byTeam.id, { byStaff: true });

    expect(await rowOf(byClient.id)).toMatchObject({
      orderedForDay: true,
      lastContact: { mode: "phone", day: serviceDay(0) },
      orderAfterContact: { orderId: clientOrder, serviceDay: TOMORROW, origin: "self_service" },
    });
    expect((await rowOf(byTeam.id)).orderAfterContact).toMatchObject({
      orderId: teamOrder,
      origin: "back_office",
    });
  });

  it("ne compte ni une commande annulée, ni une commande d'avant l'appel", async () => {
    const company = await createCompany(ctx.prisma);
    await ordered(company.id, { day: serviceDay(-1), placedAt: daysAgo(2) });
    await call(company.id);
    await ordered(company.id, { status: "cancelled" });

    expect(await rowOf(company.id)).toMatchObject({
      orderedForDay: false,
      orderAfterContact: null,
    });
  });

  it("annule un contact noté par erreur : le précédent revient, le suivi ne le compte plus", async () => {
    const company = await createCompany(ctx.prisma);
    await call(company.id);
    const kept = (await rowOf(company.id)).lastContact?.contactId;
    await call(company.id);
    const mistaken = (await rowOf(company.id)).lastContact?.contactId ?? "";
    expect(mistaken).not.toBe(kept);

    const withdraw = (companyId: string, contactId: string) =>
      ctx.asSub(E2E_STAFF_SUB).delete(`/admin/companies/${companyId}/noted-contacts/${contactId}`);
    await withdraw(company.id, mistaken).expect(204);
    await withdraw(company.id, mistaken).expect(204);

    expect((await rowOf(company.id)).lastContact?.contactId).toBe(kept);
    const facts = await ctx.prisma.activityEvent.count({
      where: { subjectId: company.id, type: "company.contact_withdrawn" },
    });
    expect(facts).toBe(1);

    const other = await createCompany(ctx.prisma);
    await withdraw(other.id, kept ?? "").expect(404);

    await withdraw(company.id, kept ?? "").expect(204);
    expect((await rowOf(company.id)).lastContact).toBeNull();
  });

  it("rend la dernière commande et son HT, et compte les commandes du jour, pas les clients", async () => {
    const company = await createCompany(ctx.prisma);
    await ordered(company.id, { placedAt: daysAgo(2) });
    const last = await ordered(company.id, { placedAt: daysAgo(1) });
    await ordered(company.id, { status: "cancelled" });

    const row = await rowOf(company.id);
    expect(row.lastOrder).toMatchObject({ orderId: last, pretaxCents: 1_000 });
    expect(row.lastOrder?.isFirst).toBe(false);
    expect(row.ordersForDay).toBe(2);
    expect((await read()).ordersForDay).toBe(2);
  });

  it("dit la première commande, sans compter les offertes ni les annulées", async () => {
    const company = await createCompany(ctx.prisma);
    await ordered(company.id, { offer: "tasting", placedAt: daysAgo(3) });
    await ordered(company.id, { status: "cancelled", placedAt: daysAgo(2) });
    await ordered(company.id);
    expect((await rowOf(company.id)).lastOrder?.isFirst).toBe(true);
  });

  it("lit un groupe avec ses sous-comptes : le jour, et la suite de l'appel", async () => {
    const parent = await createCompany(ctx.prisma, { raisonSociale: "Groupe" });
    const site = await createCompany(ctx.prisma, { raisonSociale: "Site" });
    await ctx.prisma.company.update({
      where: { id: site.id },
      data: { parentCompanyId: parent.id },
    });
    await call(parent.id);
    const order = await ordered(site.id);

    expect(await rowOf(parent.id)).toMatchObject({
      lastOrderAt: null,
      orderedForDay: false,
      subAccounts: { count: 1, orderedForDay: 1 },
      orderAfterContact: { orderId: order, subAccountName: "Site", subAccountsSince: 1 },
    });
  });

  it("tient une commande offerte pour du démarchage, pas une commande interne", async () => {
    const courted = await createCompany(ctx.prisma);
    const inHouse = await createCompany(ctx.prisma);
    await call(courted.id);
    await ordered(courted.id, { offer: "tasting", byStaff: true });
    await ordered(inHouse.id, { offer: "in_house" });

    const row = await rowOf(courted.id);
    expect(row).toMatchObject({
      lastOrderAt: null,
      lastOrder: null,
      orderedForDay: false,
      ordersForDay: 0,
      orderAfterContact: null,
    });
    expect(row.lastOfferedAt).not.toBeNull();
    expect(await rowOf(inHouse.id)).toMatchObject({
      orderedForDay: true,
      lastOfferedAt: null,
      lastOrder: { pretaxCents: null },
    });
    expect(await read()).toMatchObject({ ordersForDay: 2, offeredOrdersForDay: 1 });
  });

  it("rend le détenteur en tête, puis les autres contacts avec leur rôle", async () => {
    const company = await createCompany(ctx.prisma);
    await ctx.prisma.companyContact.create({
      data: {
        companyId: company.id,
        prenom: "Lou",
        nom: "Martin",
        email: "lou@lfc.test",
        telephone: "0600000001",
        role: "orders",
      },
    });

    const row = await rowOf(company.id);
    expect(row.contactRole).toBe("owner");
    expect(row.contacts).toMatchObject([
      { contactId: null, role: "owner" },
      { name: "Lou Martin", role: "orders", phone: "0600000001" },
    ]);
  });

  it("range un sous-compte sous son principal, et écarte les comptes résiliés", async () => {
    const parent = await createCompany(ctx.prisma, { raisonSociale: "Groupe" });
    const site = await createCompany(ctx.prisma, { raisonSociale: "Site" });
    await ctx.prisma.company.update({
      where: { id: site.id },
      data: { parentCompanyId: parent.id },
    });
    const gone = await createCompany(ctx.prisma, { status: "terminated" });

    expect((await rowOf(site.id)).parent).toEqual({ id: parent.id, name: "Groupe" });
    const ids = (await read()).rows.map((row) => row.companyId);
    expect(ids).toContain(parent.id);
    expect(ids).not.toContain(gone.id);
  });

  it("annonce une récurrence prévue ou refusée, pas celle d'un panier en pause", async () => {
    const planned = await createCompany(ctx.prisma);
    const refused = await createCompany(ctx.prisma);
    const paused = await createCompany(ctx.prisma);
    await occurrence(planned.id);
    await occurrence(refused.id, { refusal: "Article retiré de la vente" });
    await occurrence(paused.id, { status: "paused" });

    expect(await rowOf(planned.id)).toMatchObject({
      orderedForDay: false,
      expectedOrder: { source: "basket", state: "expected", reason: null },
    });
    expect((await rowOf(refused.id)).expectedOrder).toEqual({
      source: "basket",
      state: "refused",
      reason: "Article retiré de la vente",
    });
    expect((await rowOf(paused.id)).expectedOrder).toBeNull();
  });

  it("dit d'une commande planifiée sans heure qu'elle est incomplète", async () => {
    const company = await createCompany(ctx.prisma);
    const now = new Date();
    await ctx.prisma.plannedColumn.create({
      data: {
        id: `col-${company.id}`,
        userId: "acheteur",
        companyId: company.id,
        serviceDay: new Date(`${TOMORROW}T00:00:00.000Z`),
        lines: [{ sku: "VIE-001-1", quantity: 6 }],
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
    });

    expect((await rowOf(company.id)).expectedOrder).toEqual({
      source: "planner",
      state: "incomplete",
      reason: null,
    });
  });

  it("refuse un jour qui n'existe pas (400)", async () => {
    await ctx.asSub(E2E_STAFF_SUB).get("/admin/order-reminders?date=2030-02-30").expect(400);
  });

  it("refuse sans le droit des fiches (403)", async () => {
    const member = await ctx.prisma.staffUser.create({
      data: {
        firstName: "Sans",
        lastName: "Fiches",
        email: "sans-fiches@lfc.test",
        role: "commercial",
        status: "active",
        auth0Id: "sans-fiches",
      },
    });
    await ctx.prisma.staffPermissionOverride.create({
      data: {
        staffUserId: member.id,
        resource: "b2b_companies",
        action: "read",
        effect: "deny",
      },
    });
    await ctx.asSub("sans-fiches").get(`/admin/order-reminders?date=${TOMORROW}`).expect(403);
  });
});
