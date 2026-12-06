/**
 * E2E de la **Supervision du jour** (`GET /admin/supervision/day`) — plan
 * `documentation/supervision/architecture-supervision-du-jour.md`.
 *
 * Ce qui ne se prouve qu'avec du vrai SQL : le jour (colonne `date`), le filtre
 * d'argent partagé avec le dossier du jour, le compte des commandes sans date,
 * et le mur de la ressource `b2b_supervision`.
 *
 * ⚠️ **Exception gardée du plan T (2026-10-25)** : les commandes sont écrites
 * par Prisma, et c'est voulu. La suite éprouve un LECTEUR sur une matrice
 * d'états que la passation ne produit pas d'un geste : `confirmed` et `draft`
 * côte à côte, `ready` sans colisage, une commande sans jour de service, un
 * créneau d'hier (l'heure limite refuserait la passation). Les passer par le
 * vrai chemin demanderait le fournil, le colisage et une horloge antidatée
 * pour éprouver une requête de comptage. Les numéros suivent le format réel
 * (`ORD-<n>`).
 *
 * Toutes les dates sont RELATIVES (`serviceDay`) : la vue compare le créneau à
 * l'horloge.
 */
import { instantToLocal } from "@lfd/contracts";
import { type DaySupervisionView, type StaffRole } from "@lfd/backoffice-contracts";
import type request from "supertest";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import type { OrderStatus, PaymentStatus, Prisma } from "../src/platform/database/client/client.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createGuest, createUser } from "./factories.js";

const DAY = serviceDay();
const OTHER_DAY = serviceDay(8);
/** Hier : un créneau promis y est toujours passé, quelle que soit l'heure du test. */
const YESTERDAY = serviceDay(-1);

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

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

/** Une fiche staff active du rôle donné ; rend son agent. */
async function staffAs(role: StaffRole): Promise<request.Agent> {
  const sub = `staff-supervision-${role}`;
  await ctx.prisma.staffUser.create({
    data: {
      firstName: "Test",
      lastName: role,
      email: `supervision-${role}@lfc.test`,
      role,
      status: "active",
      auth0Id: sub,
    },
  });
  return ctx.asSub(sub);
}

interface OrderSeed {
  readonly reference: string;
  readonly day: string | null;
  readonly status?: OrderStatus;
  readonly paymentStatus?: PaymentStatus;
  readonly clientele?: "pro" | "public";
  readonly companyId?: string | null;
  readonly placedByUserId: string;
  readonly fulfillmentMethod?: "pickup" | "delivery";
  readonly fulfillment?: Prisma.InputJsonValue;
}

let seq = 0;

/** Écriture brute assumée : cf. l'en-tête (plan T, exception du 2026-10-25). */
const PICKUP_FULFILLMENT = {
  window: { value: { start: "05:30", end: "06:30" }, source: "override" },
  contact: { value: null, source: "default" },
  signatureRequired: { value: false, source: "default" },
};

const DELIVERY_FULFILLMENT = {
  window: { value: { start: null, end: "11:00" }, source: "default" },
  contact: { value: null, source: "default" },
  signatureRequired: { value: false, source: "default" },
};

function fulfillmentOf(seed: OrderSeed): { fulfillment?: Prisma.InputJsonValue } {
  if (seed.fulfillment !== undefined) {
    return { fulfillment: seed.fulfillment };
  }
  // Un retrait porte son créneau, une livraison son échéance (CHECK en base,
  // 2026-10-25) : la Supervision n'en lit pas l'heure ici.
  return (seed.fulfillmentMethod ?? "pickup") === "pickup"
    ? { fulfillment: PICKUP_FULFILLMENT }
    : { fulfillment: DELIVERY_FULFILLMENT };
}

async function seedOrder(seed: OrderSeed): Promise<void> {
  seq += 1;
  await ctx.prisma.order.create({
    data: {
      // Écrite à la main, hors agrégat : la méthode du pro et d'avant la voie B.
      vatMethod: "line_ht",
      orderNumber: seed.reference,
      companyId: seed.companyId ?? null,
      placedByUserId: seed.placedByUserId,
      clientele: seed.clientele ?? "pro",
      status: seed.status ?? "placed",
      paymentStatus: seed.paymentStatus ?? "not_required",
      requestedDeliveryDate: seed.day === null ? null : new Date(`${seed.day}T00:00:00.000Z`),
      fulfillmentMethod: seed.fulfillmentMethod ?? "pickup",
      // Un retrait porte son créneau (CHECK `orders_pickup_has_window`,
      // 2026-10-25) : la Supervision n'en lit pas la tranche ici.
      ...fulfillmentOf(seed),
      subtotalCents: 1000 + seq,
      totalCents: 1234 + seq,
    },
  });
}

/** Un pro (société + membre) et un particulier sans compte. */
async function seedParties(): Promise<{ companyId: string; memberId: string; guestId: string }> {
  const company = await createCompany(ctx.prisma, { raisonSociale: "Boulangerie du Col" });
  const member = await createUser(ctx.prisma, { auth0Sub: "auth0|pro", email: "pro@col.fr" });
  await attachTo(ctx.prisma, member.id, company.id);
  const guest = await createGuest(ctx.prisma, {
    email: "visiteur@exemple.fr",
    firstName: "Léa",
    phone: "0600000000",
  });
  return { companyId: company.id, memberId: member.id, guestId: guest.id };
}

async function supervise(
  day: string,
  agent = ctx.asSub(E2E_STAFF_SUB),
): Promise<DaySupervisionView> {
  const response = await agent.get(`/admin/supervision/day?date=${day}`).expect(200);
  return jsonBody<DaySupervisionView>(response);
}

describe("la Supervision du jour", () => {
  it("refuse à qui n'a pas le droit (403), même avec les commandes en écriture", async () => {
    const agent = await staffAs("commercial");
    await agent.get(`/admin/supervision/day?date=${DAY}`).expect(403);
  });

  it("refuse une date mal formée (400)", async () => {
    await ctx.asSub(E2E_STAFF_SUB).get("/admin/supervision/day?date=demain").expect(400);
  });

  it("compte le flux du jour par acheminement, sans les autres jours ni les brouillons", async () => {
    const { companyId, memberId } = await seedParties();
    const pro = { companyId, placedByUserId: memberId };
    await seedOrder({ ...pro, reference: "ORD-1", day: DAY, status: "placed" });
    await seedOrder({ ...pro, reference: "ORD-2", day: DAY, status: "confirmed" });
    await seedOrder({ ...pro, reference: "ORD-3", day: DAY, status: "ready" });
    await seedOrder({ ...pro, reference: "ORD-4", day: DAY, status: "fulfilled" });
    await seedOrder({ ...pro, reference: "ORD-5", day: DAY, status: "cancelled" });
    await seedOrder({ ...pro, reference: "ORD-6", day: DAY, status: "draft" });
    await seedOrder({
      ...pro,
      reference: "ORD-7",
      day: DAY,
      status: "ready",
      fulfillmentMethod: "delivery",
    });
    await seedOrder({ ...pro, reference: "ORD-8", day: OTHER_DAY, status: "placed" });

    const view = await supervise(DAY);

    expect(view.date).toBe(DAY);
    expect(view.flow).toEqual([
      {
        fulfillmentMethod: "pickup",
        placed: 1,
        inProduction: 1,
        ready: 1,
        handedOver: 1,
        cancelled: 1,
        cancelledAfterPlan: 0,
      },
      {
        fulfillmentMethod: "delivery",
        placed: 0,
        inProduction: 0,
        ready: 1,
        handedOver: 0,
        cancelled: 0,
        cancelledAfterPlan: 0,
      },
    ]);
  });

  it("compte à part les commandes OUVERTES sans date de service", async () => {
    const { companyId, memberId } = await seedParties();
    await seedOrder({ companyId, placedByUserId: memberId, reference: "ORD-1", day: null });
    await seedOrder({ companyId, placedByUserId: memberId, reference: "ORD-2", day: DAY });
    // Closes sans date : plus aucun geste à faire, elles ne comptent pas.
    await seedOrder({
      companyId,
      placedByUserId: memberId,
      reference: "ORD-3",
      day: null,
      status: "fulfilled",
    });
    await seedOrder({
      companyId,
      placedByUserId: memberId,
      reference: "ORD-4",
      day: null,
      status: "cancelled",
    });

    const view = await supervise(DAY);

    expect(view.undated).toBe(1);
    expect(view.flow[0]?.placed).toBe(1);
  });

  it("écarte la carte en l'air du particulier ET du pro (D2, 2026-09-22)", async () => {
    const { companyId, memberId, guestId } = await seedParties();
    await seedOrder({
      reference: "ORD-9",
      day: DAY,
      clientele: "public",
      paymentStatus: "pending",
      placedByUserId: guestId,
    });
    await seedOrder({
      reference: "ORD-10",
      day: DAY,
      paymentStatus: "pending",
      companyId,
      placedByUserId: memberId,
    });

    const view = await supervise(DAY);

    // Jusqu'au 2026-09-22 le pro en attente était gardé ; un règlement en vol
    // ne produit plus pour personne.
    expect(view.flow.reduce((sum, row) => sum + row.placed, 0)).toBe(0);
  });

  it("signale un créneau promis dépassé, et ne rend ni montant ni e-mail", async () => {
    const { guestId } = await seedParties();
    await seedOrder({
      reference: "ORD-11",
      day: YESTERDAY,
      status: "ready",
      clientele: "public",
      paymentStatus: "paid",
      placedByUserId: guestId,
      fulfillment: {
        window: { value: { start: "07:00", end: "08:00" }, source: "override" },
        contact: { value: null, source: "default" },
        signatureRequired: { value: false, source: "default" },
      },
    });

    const view = await supervise(YESTERDAY);

    expect(view.late).toEqual([
      expect.objectContaining({
        reference: "ORD-11",
        customerName: "Léa",
        stage: "ready",
        rule: "not_handed_over_after_window",
        window: { start: "07:00", end: "08:00", source: "override" },
      }),
    ]);
    const raw = JSON.stringify(view);
    expect(raw).not.toContain("@");
    expect(raw).not.toMatch(/cents/iu);
    expect(raw).not.toContain("0600000000");
  });

  it("ne juge jamais une heure d'ouverture recopiée", async () => {
    const { companyId, memberId } = await seedParties();
    await seedOrder({
      reference: "ORD-12",
      day: YESTERDAY,
      companyId,
      placedByUserId: memberId,
      fulfillment: {
        window: { value: { start: "07:00", end: "08:00" }, source: "default" },
        contact: { value: null, source: "default" },
        signatureRequired: { value: false, source: "default" },
      },
    });

    expect((await supervise(YESTERDAY)).late).toEqual([]);
  });

  /**
   * La tolérance de retard (Hugo, 2026-11-03) : une commande prête dont le
   * créneau a fini il y a cinq minutes n'est pas en retard sous la tolérance
   * de 15 minutes, et l'est dès qu'on la ramène à 0 — la preuve que la
   * fixture juge bien ce créneau.
   */
  it("ne signale pas un créneau dépassé de cinq minutes sous la tolérance de 15", async () => {
    const { guestId } = await seedParties();
    const MINUTE_MS = 60_000;
    // Relatif à l'horloge : la fin du créneau est il y a cinq minutes, à Paris —
    // six si la cinquième tombe à minuit pile, où aucun créneau du jour ne finit.
    const fiveAgo = instantToLocal(new Date(Date.now() - 5 * MINUTE_MS));
    const endedAgoMs = (fiveAgo.time === "00:00" ? 6 : 5) * MINUTE_MS;
    const ended = instantToLocal(new Date(Date.now() - endedAgoMs));
    // Un créneau d'une demi-heure au plus, borné au jour de la fin : juste après
    // minuit, une demi-heure en arrière tombe la veille, et un créneau dont le
    // début suit la fin n'est jamais dépassé (rouge en CI à 00 h 14, Paris).
    const halfHourBefore = instantToLocal(new Date(Date.now() - endedAgoMs - 30 * MINUTE_MS));
    const opened = halfHourBefore.day === ended.day ? halfHourBefore : { ...ended, time: "00:00" };
    await seedOrder({
      reference: "ORD-13",
      day: ended.day,
      status: "ready",
      // Réglée, comme ORD-11 : un règlement en vol n'est pas supervisé.
      clientele: "public",
      paymentStatus: "paid",
      placedByUserId: guestId,
      fulfillment: {
        window: { value: { start: opened.time, end: ended.time }, source: "override" },
        contact: { value: null, source: "default" },
        signatureRequired: { value: false, source: "default" },
      },
    });

    expect((await supervise(ended.day)).late).toEqual([]);

    await ctx
      .asSub(E2E_STAFF_SUB)
      .patch("/admin/order-cutoff-settings")
      .send({ lateToleranceMinutes: 0 })
      .expect(204);
    expect((await supervise(ended.day)).late.map((late) => late.reference)).toEqual(["ORD-13"]);
  });
});
