/**
 * **Folie Event — l'équipe rembourse** (`plan-e5.md`, § 6.2, lot E5.1b) : des
 * billets d'une commande payée, billet par billet, sous le droit
 * `folie_event_refunds`. Billets annulés, demande à `payment` et décision
 * écrite dans une transaction : un refus de `payment` défait tout. Une
 * commande dont TOUS les billets sont rendus d'un geste est annulée pour
 * `payment` ; un billet sur deux ne l'annule pas.
 */
import type { FolieEventGuestsPageView } from "../src/folie-event/ticketing/guests/application/guest.views.js";
import { FolieEventOrderSettlement } from "../src/folie-event/ticketing/purchase/application/folie-event-order-settlement.js";
import { orderSubject } from "../src/folie-event/ticketing/purchase/application/purchase-subject.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride, recordCardEvent } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { MARIE_SUB, eventScene, poster } from "./folie-event-scene.js";
import {
  PRICE_CENTS,
  linkAccount,
  paying,
  sellingEvent,
  settled,
  type Paying,
} from "./folie-event-purchases-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fe_rd"),
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs } = await eventScene(ctx));
  image = await poster(ctx, 936);
  await linkAccount(ctx, arcs);
});

const admin = () => ctx.asSub("staff-e2e");

interface PaidPurchase {
  readonly buyer: Paying;
  readonly eventId: string;
  readonly ticketIds: readonly string[];
}

/** Deux billets payés. */
async function paidPurchase(): Promise<PaidPurchase> {
  const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
  const buyer = await paying(ctx, event, 2);
  await settled(ctx, buyer);
  const tickets = await ctx.prisma.folieEventTicket.findMany({
    where: { purchaseId: buyer.purchaseId },
    orderBy: { id: "asc" },
  });
  return { buyer, eventId: event.id, ticketIds: tickets.map(({ id }) => id) };
}

function refund(purchaseId: string, ticketIds: readonly string[], sub = "staff-e2e") {
  return ctx
    .asSub(sub)
    .post(`/folie-event/admin/purchases/${purchaseId}/refunds`)
    .set(INTENT_KEY, freshIntent())
    .send({ ticketIds });
}

async function amountRequests(purchase: PaidPurchase): Promise<readonly (number | null)[]> {
  const payment = await ctx.prisma.folieEventPurchase.findUniqueOrThrow({
    where: { id: purchase.buyer.purchaseId },
  });
  const rows = await ctx.prisma.cardRefundRequest.findMany({
    where: { paymentId: payment.cardPaymentId ?? "" },
    orderBy: { requestedAt: "asc" },
  });
  return rows.map(({ amountCents }) => amountCents);
}

function isCancelled(purchaseId: string): Promise<boolean> {
  return ctx.app.get(FolieEventOrderSettlement).isCancelled(orderSubject(purchaseId));
}

/** Régression : les acheteurs manquaient à la liste des inscrits, aucune commande ne s'y trouvait. */
describe("Folie Events — les acheteurs parmi les inscrits", () => {
  it("une commande payée s'y lit avec ses billets et son montant, une commande qui attend son paiement non", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paying(ctx, event, 2);
    const read = async (query = "") =>
      jsonBody<FolieEventGuestsPageView>(
        await admin().get(`/folie-event/admin/events/${event.id}/guests${query}`).expect(200),
      );
    expect(await read()).toMatchObject({ total: 0, items: [] });

    await settled(ctx, buyer);

    const page = await read();
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      kind: "purchase",
      id: buyer.purchaseId,
      purchase: { state: "paid", totalCents: 2 * PRICE_CENTS },
    });
    expect(page.items[0]?.tickets.map(({ state }) => state)).toEqual(["valid", "valid"]);
    expect(await read("?offset=10")).toMatchObject({ total: 1, items: [] });
    expect(await read("?q=introuvable")).toMatchObject({ total: 0 });
  });
});

describe("Folie Events — rembourser billet par billet", () => {
  it("deux gestes successifs : chacun ne rend que son billet, le troisième est refusé ; la commande n'est pas annulée", async () => {
    const purchase = await paidPurchase();
    const [first, second] = purchase.ticketIds;
    if (first === undefined || second === undefined) throw new RangeError("deux billets attendus");

    await refund(purchase.buyer.purchaseId, [first]).expect(204);
    await refund(purchase.buyer.purchaseId, [second]).expect(204);
    await refund(purchase.buyer.purchaseId, [first]).expect(409);

    expect(await amountRequests(purchase)).toEqual([PRICE_CENTS, PRICE_CENTS]);
    const tickets = await ctx.prisma.folieEventTicket.findMany({
      where: { purchaseId: purchase.buyer.purchaseId },
    });
    expect(tickets.map(({ state, cancellationReason }) => [state, cancellationReason])).toEqual([
      ["cancelled", "refunded"],
      ["cancelled", "refunded"],
    ]);
    const decisions = await ctx.prisma.folieEventRefundDecision.findMany({
      where: { purchaseId: purchase.buyer.purchaseId, legalEntityId: arcs },
      include: { lines: true },
    });
    expect(decisions.map(({ scope, lines }) => [scope, lines.length])).toEqual([
      ["tickets", 1],
      ["tickets", 1],
    ]);
    expect(await isCancelled(purchase.buyer.purchaseId)).toBe(false);
    const stock = await ctx.prisma.folieEventSeatStock.findFirstOrThrow({
      where: { sessionId: tickets[0]?.sessionId ?? "" },
    });
    expect(stock.taken).toBe(0);
  });

  it("tous les billets d'un geste : la décision vise la commande entière, et payment la lit annulée", async () => {
    const purchase = await paidPurchase();

    await refund(purchase.buyer.purchaseId, purchase.ticketIds).expect(204);

    expect(await amountRequests(purchase)).toEqual([2 * PRICE_CENTS]);
    const decision = await ctx.prisma.folieEventRefundDecision.findFirstOrThrow({
      where: { purchaseId: purchase.buyer.purchaseId, legalEntityId: arcs },
    });
    expect(decision).toMatchObject({ reason: "team_gesture", scope: "whole_purchase" });
    expect(decision.paymentRequestIds).toHaveLength(1);
    expect(await isCancelled(purchase.buyer.purchaseId)).toBe(true);
    expect(
      await ctx.prisma.activityEvent.count({ where: { type: "folie_event_purchase.refunded" } }),
    ).toBe(1);
  });

  it("un refus de payment défait tout : aucun billet annulé, aucune décision", async () => {
    const purchase = await paidPurchase();
    // Rendu chez le prestataire, hors plateforme : il ne reste que 5 € à rendre, moins qu'un billet.
    await recordCardEvent(ctx, (eventId) => ({
      kind: "refund",
      eventId,
      eventType: "refund.updated",
      providerRef: purchase.buyer.providerRef,
      refundId: "re_fe_out",
      amountCents: 2 * PRICE_CENTS - 500,
      currency: "eur",
      status: "succeeded",
      createdAt: new Date(daysAgo(0)),
    }));

    const refused = await refund(purchase.buyer.purchaseId, purchase.ticketIds.slice(0, 1));

    expect(refused.status).toBe(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe(
      "payment.card_refund.amount_exceeds_remainder",
    );

    expect(
      await ctx.prisma.folieEventTicket.count({
        where: { purchaseId: purchase.buyer.purchaseId, state: "valid" },
      }),
    ).toBe(2);
    expect(await ctx.prisma.folieEventRefundDecision.count()).toBe(0);
  });

  it("un billet annulé par l'équipe se rend, et sort de « À rembourser »", async () => {
    const purchase = await paidPurchase();
    const [ticketId] = purchase.ticketIds;
    await admin()
      .post(`/folie-event/admin/tickets/${ticketId ?? ""}/cancel`)
      .send({ reason: "Double achat" })
      .expect(204);
    const dueOf = async () =>
      jsonBody<unknown[]>(
        await admin().get(`/folie-event/admin/events/${purchase.eventId}/refunds-due`).expect(200),
      );
    expect(await dueOf()).toHaveLength(1);

    await refund(purchase.buyer.purchaseId, [ticketId ?? ""]).expect(204);

    expect(await dueOf()).toEqual([]);
    expect(await amountRequests(purchase)).toEqual([PRICE_CENTS]);
    const ticket = await ctx.prisma.folieEventTicket.findUniqueOrThrow({
      where: { id: ticketId ?? "" },
    });
    expect(ticket.cancellationReason).toBe("cancelled_by_team");
  });

  it("sans le droit des remboursements, refusé ; une commande inconnue répond 404", async () => {
    const purchase = await paidPurchase();
    await refund(purchase.buyer.purchaseId, purchase.ticketIds, MARIE_SUB).expect(403);
    await refund("inconnue", purchase.ticketIds).expect(404);
    expect(await ctx.prisma.folieEventRefundDecision.count()).toBe(0);
  });
});
