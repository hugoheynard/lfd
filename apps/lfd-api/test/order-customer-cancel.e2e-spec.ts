/**
 * E2E de **l'annulation par le client connecté** (doc
 * `documentation/commandes/annulation/annulation-par-le-client.md`, lot C6,
 * C6.10) — le mur, le réglage, l'argent, le journal et le courriel, la course
 * avec la clôture. L'invité est dans `order-guest-cancel.e2e-spec.ts`.
 *
 * Non-régression du noyau : les suites `order-staff-cancel*` tournent
 * inchangées sur le même `OrderCancellation`.
 */
import type { AdminOrdersPage, AdminOrderView, CustomerOrderDetailView } from "@lfd/contracts";
import type request from "supertest";

import {
  CompanyStatus,
  CustomerRole,
  OrderStatus,
  PaymentStatus,
} from "../src/platform/database/client/client.js";
import { daysAgo, E2E_STAFF_SUB, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import {
  bootCustomerScene,
  company,
  customer,
  customerCancel,
  member,
  seedCustomerOrder,
  setCancellation,
} from "./order-customer-cancel-scene.js";
import {
  cancelledMails,
  deliver,
  resetScene,
  gestureDuringRead,
  scene,
  withdrawals,
} from "./order-staff-cancel-scene.js";
import { seedOrder } from "./order-staff-cancel-orders.js";
import { customerCancellationDeadlineOf } from "../src/lafoliecoffee/orders/cancellation/domain/services/customer-cancellation-window.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootCustomerScene();
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await resetScene();
});

const codeOf = (response: request.Response) => jsonBody<{ readonly code: string }>(response).code;

const cancelColumns = (orderId: string) =>
  ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      status: true,
      cancelledBy: true,
      cancelledByKind: true,
      cancelledByUserId: true,
      cancellationReason: true,
      cancellationReasonCode: true,
    },
  });

const deadlineOf = (orderId: string) =>
  ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      customerCancellableUntil: true,
      customerCancellationFixed: true,
      customerCancellationHoursBefore: true,
    },
  });

/** Une commande de société, et un membre ACCEPTÉ de cette société. */
async function proOrder(
  role: CustomerRole = CustomerRole.orders,
  payment: PaymentStatus = PaymentStatus.pending,
) {
  const companyId = await company();
  const author = await customer();
  await member(author.id, companyId);
  const other = await customer();
  await member(other.id, companyId, { role });
  const order = await seedCustomerOrder({ placedByUserId: author.id, companyId, payment });
  return { companyId, author, other, ...order };
}

describe("le mur (C6.2)", () => {
  it("membre `orders` d'une société : 204, même sur la commande d'un autre membre (Q-C6.3)", async () => {
    const { other, orderId } = await proOrder();
    await customerCancel(other.sub, orderId).expect(204);
    expect(await cancelColumns(orderId)).toMatchObject({
      status: OrderStatus.cancelled,
      cancelledBy: null,
      cancelledByKind: "customer",
      cancelledByUserId: other.id,
    });
  });

  it("l'équipe voit qui a annulé : le client, son rôle et son enseigne, dans la fiche et la liste", async () => {
    const { other, orderId } = await proOrder(CustomerRole.billing);
    await customerCancel(other.sub, orderId).expect(204);

    const staff = ctx.asSub(E2E_STAFF_SUB);
    const view = jsonBody<AdminOrderView>(await staff.get(`/admin/orders/${orderId}`).expect(200));
    expect(view.trail?.placedBy).toMatchObject({ kind: "customer", role: "orders", site: null });
    expect(view.trail?.cancellation?.by).toMatchObject({
      kind: "customer",
      role: "billing",
      enseigne: expect.stringMatching(/^Hôtel /u) as string,
      site: null,
    });
    expect(view.trail?.cancellation?.at).not.toBeNull();

    // Non réglée, la commande est une tentative : elle se lit dans les deux vues.
    const rows = [];
    for (const view of ["orders", "abandoned_attempts"]) {
      const page = jsonBody<AdminOrdersPage>(
        await staff.get(`/admin/orders?status=cancelled&view=${view}`).expect(200),
      );
      rows.push(...page.rows);
    }
    expect(rows.find((row) => row.id === orderId)?.cancelledBy).toBe("customer");
  });

  it("membre `billing` : 204 (Q-C6.2)", async () => {
    const { other, orderId } = await proOrder(CustomerRole.billing);
    await customerCancel(other.sub, orderId).expect(204);
  });

  it("membre d'une AUTRE société : 404, jamais 403", async () => {
    const { orderId } = await proOrder();
    const stranger = await customer();
    await member(stranger.id, await company());
    const response = await customerCancel(stranger.sub, orderId);
    expect(response.status).toBe(404);
    expect((await cancelColumns(orderId)).status).toBe(OrderStatus.placed);
  });

  /**
   * B2 : le mur exige un rattachement ACCEPTÉ. Une invitation PÉRIMÉE non
   * acceptée ne l'est jamais — 404. Une invitation VIVANTE, elle, est acceptée
   * par la résolution du `Principal` à la première requête
   * (`MembershipAcceptance.acceptLive`, lu le 2026-10-13) : le cas « vivante
   * non acceptée » n'atteint jamais le mur par HTTP, et se tient au test de
   * l'adaptateur et du handler.
   */
  it("invitation PÉRIMÉE non acceptée : 404 (B2)", async () => {
    const { companyId, orderId } = await proOrder();
    const invited = await customer();
    // Une entrée ailleurs, pour que la personne passe la porte d'entrée.
    await member(invited.id, await company());
    await ctx.prisma.membership.create({
      data: {
        userId: invited.id,
        companyId,
        role: CustomerRole.orders,
        invitedAt: new Date(daysAgo(30)),
        acceptedAt: null,
      },
    });
    await customerCancel(invited.sub, orderId).expect(404);
  });

  it("invitation VIVANTE : acceptée à la première requête, elle annule (204)", async () => {
    const { companyId, orderId } = await proOrder();
    const invited = await customer();
    await member(invited.id, companyId, { accepted: false });
    await customerCancel(invited.sub, orderId).expect(204);
    const membership = await ctx.prisma.membership.findFirstOrThrow({
      where: { userId: invited.id, companyId },
      select: { acceptedAt: true },
    });
    expect(membership.acceptedAt).not.toBeNull();
  });

  it.each([CompanyStatus.suspended, CompanyStatus.terminated])(
    "société %s : refus (B2), la commande reste",
    async (status) => {
      const { companyId, other, orderId } = await proOrder();
      await ctx.prisma.company.update({ where: { id: companyId }, data: { status } });
      await customerCancel(other.sub, orderId).expect(404);
      expect((await cancelColumns(orderId)).status).toBe(OrderStatus.placed);
    },
  );

  it("un particulier sur la commande d'un autre particulier : 404", async () => {
    await setCancellation(true);
    const author = await customer();
    const other = await customer();
    const { orderId } = await seedCustomerOrder({ placedByUserId: author.id });
    await customerCancel(other.sub, orderId).expect(404);
  });
});

describe("le réglage des particuliers (C6.3, C6.5)", () => {
  /**
   * Décision de Hugo du 2026-10-13 : il n'y a plus de réglage « fermé ». Le
   * délai est ACTIF par défaut ; désactivé, seul l'arrêt du plan de
   * production limite un particulier, comme un pro.
   *
   * Depuis le 2026-10-26, le délai est FIGÉ à la passation : le désactiver
   * après la commande ne la libère plus. Seule une commande passée sans délai
   * s'annule jusqu'à l'arrêt du plan.
   */
  it("délai actif par défaut : `too_late` à J+1, même désactivé après ; passée sans délai, elle s'annule", async () => {
    const author = await customer();
    const soon = await seedCustomerOrder({ placedByUserId: author.id, inDays: 1 });
    const refused = await customerCancel(author.sub, soon.orderId);
    expect(refused.status).toBe(409);
    expect(codeOf(refused)).toBe("orders.customer_cancel.too_late");

    await setCancellation(false);
    const still = await customerCancel(author.sub, soon.orderId);
    expect(codeOf(still)).toBe("orders.customer_cancel.too_late");

    const free = await seedCustomerOrder({ placedByUserId: author.id, inDays: 1 });
    expect(await deadlineOf(free.orderId)).toEqual({
      customerCancellableUntil: null,
      customerCancellationFixed: true,
      customerCancellationHoursBefore: null,
    });
    await customerCancel(author.sub, free.orderId).expect(204);
  });

  it("un pro n'a pas de délai, même actif", async () => {
    await setCancellation(true, 168);
    const pro = await proOrder();
    await customerCancel(pro.other.sub, pro.orderId).expect(204);
  });

  it("délai imposé dépassé : `too_late` avec l'heure ; délai tenu : 204", async () => {
    await setCancellation(true, 48);
    const author = await customer();
    const soon = await seedCustomerOrder({ placedByUserId: author.id, inDays: 1 });
    const late = await customerCancel(author.sub, soon.orderId);
    expect(late.status).toBe(409);
    expect(codeOf(late)).toBe("orders.customer_cancel.too_late");
    expect(jsonBody<{ message: string }>(late).message).toMatch(
      /jusqu'au \d{2}\/\d{2} à \d{2}:\d{2}/u,
    );

    const later = await seedCustomerOrder({ placedByUserId: author.id, inDays: 7 });
    await customerCancel(author.sub, later.orderId, { reasonCode: "wrong_date" }).expect(204);
  });

  it("un pro reçoit nul à la passation : rien à figer", async () => {
    const pro = await proOrder();
    expect(await deadlineOf(pro.orderId)).toEqual({
      customerCancellableUntil: null,
      customerCancellationFixed: false,
      customerCancellationHoursBefore: null,
    });
  });

  it("la route admin lit et pose le réglage, l'auteur figé ; un délai hors borne est un 400", async () => {
    await setCancellation(true, 12);
    const view = await ctx.asSub(E2E_STAFF_SUB).get("/admin/customer-cancellation").expect(200);
    expect(view.body).toMatchObject({ delayEnabled: true, hoursBefore: 12 });
    expect(jsonBody<{ updatedBy: string | null }>(view).updatedBy).not.toBeNull();
    await ctx
      .asSub(E2E_STAFF_SUB)
      .patch("/admin/customer-cancellation")
      .send({ hoursBefore: 169 })
      .expect(400);
  });
});

/**
 * Le délai FIGÉ à la passation (Hugo, 2026-10-26) : les CGV promettent le
 * délai rappelé avant la validation. Les jours sont relatifs (`serviceDay`) :
 * le créneau « avant midi » ancre le délai à minuit du jour, heure de Paris.
 */
describe("le délai figé à la passation (2026-10-26)", () => {
  it("posé à la passation, N heures avant l'ancre, et servi à la boutique", async () => {
    const author = await customer();
    const later = await seedCustomerOrder({ placedByUserId: author.id, inDays: 7 });
    const expected = customerCancellationDeadlineOf(24, {
      serviceDay: serviceDay(7),
      windowStart: null,
    });

    expect(await deadlineOf(later.orderId)).toEqual({
      customerCancellableUntil: expected,
      customerCancellationFixed: true,
      customerCancellationHoursBefore: 24,
    });
    const detail = await ctx.asSub(author.sub).get(`/orders/${later.orderId}`).expect(200);
    expect(jsonBody<CustomerOrderDetailView>(detail).cancellability).toMatchObject({
      cancellable: true,
      until: expected?.toISOString(),
    });
  });

  it("le réglage s'allonge après la commande : le délai figé laisse annuler", async () => {
    const author = await customer();
    const later = await seedCustomerOrder({ placedByUserId: author.id, inDays: 7 });

    // Au réglage du jour (une semaine), J+7 serait trop tard.
    await setCancellation(true, 168);
    await customerCancel(author.sub, later.orderId).expect(204);
  });

  it("le réglage se raccourcit après la commande : le délai figé refuse quand même", async () => {
    await setCancellation(true, 168);
    const author = await customer();
    const soon = await seedCustomerOrder({ placedByUserId: author.id, inDays: 3 });

    // Au réglage du jour (une heure), J+3 serait encore annulable.
    await setCancellation(true, 1);
    const refused = await customerCancel(author.sub, soon.orderId);
    expect(refused.status).toBe(409);
    expect(codeOf(refused)).toBe("orders.customer_cancel.too_late");
  });

  it("passée SANS délai puis délai réactivé : elle reste sans délai, jusqu'à l'arrêt du plan", async () => {
    await setCancellation(false);
    const author = await customer();
    const free = await seedCustomerOrder({ placedByUserId: author.id, inDays: 1 });

    // Au réglage du jour (une semaine), J+1 serait trop tard.
    await setCancellation(true, 168);
    const detail = await ctx.asSub(author.sub).get(`/orders/${free.orderId}`).expect(200);
    expect(jsonBody<CustomerOrderDetailView>(detail).cancellability).toMatchObject({
      cancellable: true,
    });
    await customerCancel(author.sub, free.orderId).expect(204);
  });

  it("une commande d'avant les colonnes (non figée) garde le calcul au réglage du jour", async () => {
    const author = await customer();
    const legacy = await seedCustomerOrder({ placedByUserId: author.id, inDays: 7 });
    // L'état des commandes passées avant les migrations du 2026-10-26 : aucune
    // passation ne l'écrit plus, seules les colonnes vides le reproduisent.
    await ctx.prisma.order.update({
      where: { id: legacy.orderId },
      data: {
        customerCancellableUntil: null,
        customerCancellationFixed: false,
        customerCancellationHoursBefore: null,
      },
    });

    await setCancellation(true, 168);
    const refused = await customerCancel(author.sub, legacy.orderId);
    expect(codeOf(refused)).toBe("orders.customer_cancel.too_late");
  });
});

describe("le geste (C6.6, C6.9)", () => {
  it("un fait, un courriel « vous avez annulé », le journal cite le client, la cloche sonne", async () => {
    await setCancellation(true);
    const author = await customer();
    const { orderId } = await seedCustomerOrder({ placedByUserId: author.id });

    await customerCancel(author.sub, orderId, {
      reasonCode: "other",
      reasonText: "Imprévu",
    }).expect(204);
    await deliver();

    expect(await cancelColumns(orderId)).toMatchObject({
      cancelledBy: null,
      cancelledByKind: "customer",
      cancelledByUserId: author.id,
      cancellationReason: "Imprévu",
      cancellationReasonCode: "other",
    });
    expect(scene.cancelledIntents).toHaveLength(1);
    expect(await withdrawals()).toHaveLength(1);
    expect(cancelledMails()).toHaveLength(1);
    expect(cancelledMails()[0]?.data).toMatchObject({ author: { kind: "self" } });
    const journal = await ctx.prisma.activityEvent.findMany({ where: { type: "order.cancelled" } });
    expect(journal[0]?.payload).toMatchObject({ cancelledBy: null, cancelledByKind: "customer" });
    const bell = await ctx.prisma.staffNotification.findMany({
      where: { kind: "order.cancelled_by_customer" },
    });
    expect(bell).toHaveLength(1);
  });

  it("payée : la demande de remboursement n'a pas d'auteur staff", async () => {
    const pro = await proOrder(CustomerRole.orders, PaymentStatus.paid);
    await customerCancel(pro.other.sub, pro.orderId).expect(204);
    // La demande du bloc `card-payment` (plan M2, lot P1.c), par le paiement de la commande.
    const request = await ctx.prisma.cardRefundRequest.findFirstOrThrow({
      where: { payment: { subjectType: "order", subjectId: pro.orderId } },
    });
    expect(request).toMatchObject({ reason: "cancellation", nature: "return", requestedBy: null });
  });

  it("second clic : `already_cancelled`", async () => {
    const pro = await proOrder();
    await customerCancel(pro.other.sub, pro.orderId).expect(204);
    const again = await customerCancel(pro.other.sub, pro.orderId);
    expect(again.status).toBe(409);
    expect(codeOf(again)).toBe("orders.customer_cancel.already_cancelled");
  });

  it("GET /orders/:id dit l'annulabilité, et le mur d'annulation y vaut `not_allowed`", async () => {
    const pro = await proOrder();
    const visible = await ctx.asSub(pro.other.sub).get(`/orders/${pro.orderId}`).expect(200);
    expect(jsonBody<CustomerOrderDetailView>(visible).cancellability).toMatchObject({
      cancellable: true,
      until: null,
      money: { kind: "nothing_charged" },
    });

    // Société suspendue : la commande se VOIT encore, elle ne s'annule plus (B2).
    await ctx.prisma.company.update({
      where: { id: pro.companyId },
      data: { status: CompanyStatus.suspended },
    });
    const seen = await ctx.asSub(pro.other.sub).get(`/orders/${pro.orderId}`).expect(200);
    expect(jsonBody<CustomerOrderDetailView>(seen).cancellability).toMatchObject({
      cancellable: false,
      code: "not_allowed",
    });
  });
});

describe("la course avec la clôture (C3.4, acteur client)", () => {
  const DAY = serviceDay();
  const closeDay = () => ctx.asSub(E2E_STAFF_SUB).post(`/admin/production/batch/${DAY}/close`);
  /** Une commande pro au compte : producible, donc inscrite par la clôture. */
  function freeProOrder() {
    return proOrder(CustomerRole.orders, PaymentStatus.not_required);
  }

  it("clôturée d'abord : le client reçoit « en préparation », sans mot du fournil", async () => {
    await seedOrder({ payment: PaymentStatus.paid });
    const pro = await freeProOrder();
    await closeDay().expect(201);
    await deliver();

    const response = await customerCancel(pro.other.sub, pro.orderId);

    expect(response.status).toBe(409);
    expect(codeOf(response)).toBe("orders.customer_cancel.in_preparation");
    expect(jsonBody<{ message: string }>(response).message).not.toMatch(/fournil/u);
  });

  /** Régression : la clôture lit sous son verrou (52561f210) ; le client attend, puis « en préparation ». */
  it("annulée pendant la lecture de la clôture : le client attend l'arrêt, puis « en préparation »", async () => {
    const paid = await seedOrder({ payment: PaymentStatus.paid });
    const pro = await freeProOrder();
    const cancelling = gestureDuringRead(() => customerCancel(pro.other.sub, pro.orderId));

    const response = await closeDay();
    const refused = await cancelling();
    await deliver();

    expect(response.status).toBe(201);
    expect(refused.status).toBe(409);
    expect(codeOf(refused)).toBe("orders.customer_cancel.in_preparation");
    expect(
      (
        await ctx.prisma.productionOrder.findMany({
          where: { serviceDay: DAY },
          select: { orderId: true },
        })
      )
        .map((row) => row.orderId)
        .sort(),
    ).toEqual([paid.orderId, pro.orderId].sort());
  });
});
