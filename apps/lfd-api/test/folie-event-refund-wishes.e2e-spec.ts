/**
 * **Folie Event — l'acheteur demande, l'équipe valide** (`plan-e5.md`,
 * § 12.2 q3 et § 12.5, lot E5.1c) : un délai par événement, une demande par
 * le lien « mes billets », jugée à la demande ; la validation en lot rend les
 * billets par une décision « demande de l'acheteur », sous le droit
 * `folie_event_refunds`. Une demande sur un billet entré depuis tombe.
 */
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { MARIE_SUB, eventScene, poster } from "./folie-event-scene.js";
import {
  PRICE_CENTS,
  linkAccount,
  paying,
  sellingEvent,
  settled,
  type Paying,
} from "./folie-event-purchases-scene.js";
import {
  allowBuyerRefund,
  askRefund,
  enter,
  purchaseAccess,
} from "./folie-event-refund-wishes-scene.js";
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
      cardProvidersOverride("pi_fe_rw"),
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
  image = await poster(ctx, 937);
  await linkAccount(ctx, arcs);
});

const admin = () => ctx.asSub("staff-e2e");

interface PaidPurchase {
  readonly buyer: Paying;
  readonly eventId: string;
  readonly token: string;
  readonly ticketIds: readonly string[];
}

/** Deux billets payés, sur un événement qui accorde `hours` heures (ou rien). */
async function paidPurchase(hours: number | null = 48): Promise<PaidPurchase> {
  const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
  await allowBuyerRefund(ctx, event.id, hours);
  const buyer = await paying(ctx, event, 2);
  await settled(ctx, buyer);
  const tickets = await ctx.prisma.folieEventTicket.findMany({
    where: { purchaseId: buyer.purchaseId },
    orderBy: { id: "asc" },
  });
  return {
    buyer,
    eventId: event.id,
    token: purchaseAccess(ctx, buyer.purchaseId),
    ticketIds: tickets.map(({ id }) => id),
  };
}

function validate(wishIds: readonly string[], sub = "staff-e2e") {
  return ctx
    .asSub(sub)
    .post("/folie-event/admin/refund-wishes/validate")
    .set(INTENT_KEY, freshIntent())
    .send({ wishIds });
}

async function wishesOf(eventId: string): Promise<readonly { id: string; willLapse: unknown }[]> {
  return jsonBody(
    await admin().get(`/folie-event/admin/events/${eventId}/refund-wishes`).expect(200),
  );
}

describe("Folie Events — la demande de remboursement de l'acheteur", () => {
  it("demandée deux fois, une seule demande ; validée, une décision « demande de l'acheteur » rend le billet", async () => {
    const purchase = await paidPurchase();
    const [first] = purchase.ticketIds;
    if (first === undefined) throw new RangeError("un billet attendu");

    await askRefund(ctx, purchase.token, first).expect(204);
    await askRefund(ctx, purchase.token, first).expect(204);

    const pending = await wishesOf(purchase.eventId);
    expect(pending).toEqual([expect.objectContaining({ willLapse: null })]);
    const preview = jsonBody<{ tickets: { id: string; pendingWish: boolean }[] }>(
      await admin()
        .get(`/folie-event/admin/purchases/${purchase.buyer.purchaseId}/refund-preview`)
        .expect(200),
    );
    expect(preview.tickets.map(({ pendingWish }) => pendingWish)).toEqual([true, false]);

    const total = (path: string) => admin().get(`/folie-event/admin/${path}`);
    const wishTotal = `events/${purchase.eventId}/refund-wishes/total?wishIds=`;
    expect(jsonBody(await total(`${wishTotal}${pending[0]?.id},inconnue`).expect(200))).toEqual({
      amountCents: PRICE_CENTS,
    });
    await total(wishTotal).expect(400);
    const ticketTotal = `purchases/${purchase.buyer.purchaseId}/refund-total?ticketIds=${purchase.ticketIds.join(",")}`;
    expect(jsonBody(await total(ticketTotal).expect(200))).toEqual({
      amountCents: 2 * PRICE_CENTS,
    });

    await validate(pending.map(({ id }) => id)).expect(204);
    // Le billet rendu ne compte plus.
    expect(jsonBody(await total(ticketTotal).expect(200))).toEqual({ amountCents: PRICE_CENTS });

    const decision = await ctx.prisma.folieEventRefundDecision.findFirstOrThrow({
      where: { purchaseId: purchase.buyer.purchaseId, legalEntityId: arcs },
      include: { lines: true },
    });
    expect(decision).toMatchObject({ reason: "buyer_request", scope: "tickets" });
    expect(decision.lines.map(({ ticketId, amountCents }) => [ticketId, amountCents])).toEqual([
      [first, PRICE_CENTS],
    ]);
    const wishes = await ctx.prisma.folieEventRefundWish.findMany({
      where: { legalEntityId: arcs },
    });
    expect(wishes.map(({ state, decisionId }) => [state, decisionId])).toEqual([
      ["granted", decision.id],
    ]);
    const ticket = await ctx.prisma.folieEventTicket.findUniqueOrThrow({ where: { id: first } });
    expect(ticket).toMatchObject({ state: "cancelled", cancellationReason: "refunded" });
    expect(await wishesOf(purchase.eventId)).toEqual([]);
  });

  it("un événement qui ne l'accorde pas, un jeton d'une autre commande : refusés", async () => {
    const purchase = await paidPurchase(null);
    const [first] = purchase.ticketIds;
    const refused = await askRefund(ctx, purchase.token, first ?? "").expect(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe("folie_event.refund_wish.not_offered");
    await askRefund(ctx, purchaseAccess(ctx, "autre"), first ?? "").expect(404);
    expect(await ctx.prisma.folieEventRefundWish.count()).toBe(0);
  });

  it("le billet entré depuis la demande : elle tombe à la validation, rien n'est rendu", async () => {
    const purchase = await paidPurchase();
    const [first] = purchase.ticketIds;
    await askRefund(ctx, purchase.token, first ?? "").expect(204);
    await enter(ctx, arcs, first ?? "", clock.now());
    const [pending] = await wishesOf(purchase.eventId);
    expect(pending?.willLapse).toBe("ticket_used");

    await validate([pending?.id ?? ""]).expect(204);

    const wish = await ctx.prisma.folieEventRefundWish.findFirstOrThrow({
      where: { legalEntityId: arcs },
    });
    expect(wish).toMatchObject({ state: "lapsed", lapseReason: "ticket_used" });
    expect(await ctx.prisma.folieEventRefundDecision.count()).toBe(0);
  });

  it("sans le droit des remboursements, refusé ; une demande inconnue répond 404", async () => {
    const purchase = await paidPurchase();
    await askRefund(ctx, purchase.token, purchase.ticketIds[0] ?? "").expect(204);
    const [pending] = await wishesOf(purchase.eventId);
    await validate([pending?.id ?? ""], MARIE_SUB).expect(403);
    await validate(["inconnue"]).expect(404);
    await admin().get("/folie-event/admin/events/inconnu/refund-wishes").expect(404);
    expect(await ctx.prisma.folieEventRefundDecision.count()).toBe(0);
  });
});
