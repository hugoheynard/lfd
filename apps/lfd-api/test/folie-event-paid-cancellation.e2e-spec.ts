/**
 * **Folie Event — annuler une soirée payante** (`plan-e5.md`, § 6.4, lot
 * E5.2) : l'aperçu, la décision écrite avec l'annulation sous le verrou
 * exclusif de l'événement — refusée si l'aperçu ne dit plus ce que la base
 * dit —, puis l'exécuteur sur le cron, qui rembourse chaque commande une fois,
 * et le tableau de suivi. Un billet déjà rendu par une décision n'est pas
 * redemandé.
 */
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
import { read } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const EVENTS = "/folie-event/admin/events";
const SWEEP = "/folie-event/admin/event-cancellations/sweep";

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fe_pc"),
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

const admin = (sub = "staff-e2e") => ctx.asSub(sub);

interface Preview {
  readonly purchases: number;
  readonly amountCents: number;
  readonly tickets: number;
  readonly usedTickets: number;
  readonly freeTickets: number;
  readonly unfulfilledPurchases: number;
}

interface Tracking {
  readonly cancellation: { readonly announcedPurchases: number } | null;
  readonly treatedPurchases: number;
  readonly remainingPurchases: number;
  readonly decidedCents: number;
}

/** Une soirée de deux commandes payées : deux billets, puis un. */
async function soldEvent(): Promise<{ eventId: string; buyers: readonly Paying[] }> {
  const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
  const first = await paying(ctx, event, 2);
  await settled(ctx, first);
  const second = await paying(ctx, event, 1);
  await settled(ctx, second);
  return { eventId: event.id, buyers: [first, second] };
}

async function preview(eventId: string): Promise<Preview> {
  return jsonBody<Preview>(
    await admin().get(`${EVENTS}/${eventId}/cancellation-preview`).expect(200),
  );
}

async function cancelPaid(eventId: string, seen: Preview, sub = "staff-e2e", status = 204) {
  const { version } = await read(ctx, eventId);
  return admin(sub)
    .post(`${EVENTS}/${eventId}/paid-cancellation`)
    .send({
      version,
      reason: "Tempête",
      purchases: seen.purchases,
      amountCents: seen.amountCents,
    })
    .expect(status);
}

function runExecutor() {
  return ctx.http().post(SWEEP).set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN).expect(200);
}

async function tracking(eventId: string): Promise<Tracking> {
  return jsonBody<Tracking>(await admin().get(`${EVENTS}/${eventId}/refund-tracking`).expect(200));
}

async function amountsRequested(): Promise<readonly (number | null)[]> {
  const rows = await ctx.prisma.cardRefundRequest.findMany({ orderBy: { amountCents: "asc" } });
  return rows.map(({ amountCents }) => amountCents);
}

describe("Folie Events — l'annulation simple ne garde pas l'argent (plan-e4, § 14.2)", () => {
  async function cancelSimply(eventId: string, status: number) {
    const { version } = await read(ctx, eventId);
    return admin()
      .post(`${EVENTS}/${eventId}/cancel`)
      .send({ version, reason: "Tempête" })
      .expect(status);
  }

  /**
   * Régression : un tarif repassé à 0 € après des ventes laissait l'annulation
   * simple annuler les billets payés en gardant l'argent.
   */
  it("refuse, même le tarif repassé à 0 €, et rien ne bouge", async () => {
    const { eventId } = await soldEvent();
    await ctx.prisma.folieEventTicketType.updateMany({
      where: { eventId },
      data: { priceCents: 0 },
    });

    const refused = await cancelSimply(eventId, 409);

    expect(jsonBody<{ message: string }>(refused).message).toContain("Remboursements");
    expect(await ctx.prisma.folieEventTicket.count({ where: { eventId, state: "valid" } })).toBe(3);
    const event = await ctx.prisma.folieEventEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(event.status).toBe("published");
  });

  it("passe sur une soirée payante que personne n'a achetée", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    await cancelSimply(event.id, 204);
  });
});

describe("Folie Events — annuler une soirée payante", () => {
  it("l'aperçu, la décision, puis l'exécuteur rembourse chaque commande une fois ; le suivi le dit", async () => {
    const { eventId } = await soldEvent();
    const seen = await preview(eventId);
    expect(seen).toEqual({
      purchases: 2,
      amountCents: 3 * PRICE_CENTS,
      tickets: 3,
      usedTickets: 0,
      freeTickets: 0,
      unfulfilledPurchases: 0,
    });

    await cancelPaid(eventId, seen);

    // La décision est prise ; aucun billet payé n'est touché avant l'exécuteur.
    expect(await ctx.prisma.folieEventTicket.count({ where: { eventId, state: "valid" } })).toBe(3);
    expect(await tracking(eventId)).toMatchObject({
      cancellation: { announcedPurchases: 2 },
      treatedPurchases: 0,
      remainingPurchases: 2,
    });

    await runExecutor();
    await runExecutor();

    expect(await amountsRequested()).toEqual([PRICE_CENTS, 2 * PRICE_CENTS]);
    const tickets = await ctx.prisma.folieEventTicket.findMany({
      where: { eventId, legalEntityId: arcs },
    });
    expect(new Set(tickets.map((t) => `${t.state}:${String(t.cancellationReason)}`))).toEqual(
      new Set(["cancelled:event_cancelled"]),
    );
    const decisions = await ctx.prisma.folieEventRefundDecision.findMany({
      where: { eventId, legalEntityId: arcs },
    });
    expect(decisions.map(({ reason, scope }) => [reason, scope])).toEqual([
      ["event_cancelled", "whole_purchase"],
      ["event_cancelled", "whole_purchase"],
    ]);
    expect(await tracking(eventId)).toMatchObject({
      treatedPurchases: 2,
      remainingPurchases: 0,
      decidedCents: 3 * PRICE_CENTS,
    });
  });

  it("un billet déjà rendu par l'équipe n'est pas redemandé", async () => {
    const { eventId, buyers } = await soldEvent();
    const [first] = buyers;
    const ticket = await ctx.prisma.folieEventTicket.findFirstOrThrow({
      where: { purchaseId: first?.purchaseId ?? "" },
      orderBy: { id: "asc" },
    });
    await admin()
      .post(`/folie-event/admin/purchases/${first?.purchaseId ?? ""}/refunds`)
      .set(INTENT_KEY, freshIntent())
      .send({ ticketIds: [ticket.id] })
      .expect(204);

    const seen = await preview(eventId);
    expect(seen).toMatchObject({ purchases: 2, amountCents: 2 * PRICE_CENTS, tickets: 2 });
    await cancelPaid(eventId, seen);
    await runExecutor();

    expect(await amountsRequested()).toEqual([PRICE_CENTS, PRICE_CENTS, PRICE_CENTS]);
    expect(await ctx.prisma.folieEventRefundDecisionLine.count()).toBe(3);
  });

  it("une commande que payment refuse : rien ne bouge pour elle, l'autre est remboursée, elle reste due", async () => {
    const { eventId, buyers } = await soldEvent();
    const [first] = buyers;
    // Rendu chez le prestataire, hors plateforme : il ne reste que 5 € à rendre sur la première.
    await recordCardEvent(ctx, (cardEventId) => ({
      kind: "refund",
      eventId: cardEventId,
      eventType: "refund.updated",
      providerRef: first?.providerRef ?? "",
      refundId: "re_fe_pc_out",
      amountCents: 2 * PRICE_CENTS - 500,
      currency: "eur",
      status: "succeeded",
      createdAt: new Date(daysAgo(0)),
    }));
    await cancelPaid(eventId, await preview(eventId));

    await runExecutor();

    expect(
      await ctx.prisma.folieEventTicket.count({
        where: { purchaseId: first?.purchaseId ?? "", state: "valid" },
      }),
    ).toBe(2);
    expect(await amountsRequested()).toEqual([PRICE_CENTS]);
    expect(await tracking(eventId)).toMatchObject({ treatedPurchases: 1, remainingPurchases: 1 });
  });

  it("un achat payé depuis l'aperçu : refus nommé, la soirée n'est pas annulée", async () => {
    const { eventId } = await soldEvent();
    const seen = await preview(eventId);

    const refused = await cancelPaid(
      eventId,
      { ...seen, purchases: seen.purchases - 1 },
      "staff-e2e",
      409,
    );

    expect(jsonBody<{ code: string }>(refused).code).toBe(
      "folie_event.event_cancellation.preview_outdated",
    );
    expect((await read(ctx, eventId)).status).not.toBe("cancelled");
    expect(await ctx.prisma.folieEventCancellation.count()).toBe(0);
  });

  it("sans le droit des remboursements, refusé ; un événement inconnu répond 404", async () => {
    const { eventId } = await soldEvent();
    const seen = await preview(eventId);
    await cancelPaid(eventId, seen, MARIE_SUB, 403);
    await admin().get(`${EVENTS}/inconnu/cancellation-preview`).expect(404);
    await admin().get(`${EVENTS}/inconnu/refund-tracking`).expect(404);
    expect(await tracking(eventId)).toMatchObject({ cancellation: null, remainingPurchases: 0 });
  });
});
