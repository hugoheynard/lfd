/**
 * **Folie Event — ce que la commande sait de l'argent rendu** (`plan-e5.md`,
 * § 6.1, lot E5.1a) : une issue de remboursement constatée par `payment` se
 * recopie dans `order_refund`, sous la société de la commande ; un
 * remboursement partiel n'annule pas la commande ; et les décisions de
 * remboursement sont des pièces, que la base refuse de réécrire.
 */
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride, recordCardEvent } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, type E2eContext } from "./e2e-harness.js";
import { eventScene, poster } from "./folie-event-scene.js";
import {
  PRICE_CENTS,
  linkAccount,
  paying,
  sellingEvent,
  settled,
  type Paying,
} from "./folie-event-purchases-scene.js";

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fe_rf"),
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
  image = await poster(ctx, 935);
  await linkAccount(ctx, arcs);
});

/** Deux billets payés. */
async function paidPurchase(): Promise<Paying> {
  const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
  const buyer = await paying(ctx, event, 2);
  await settled(ctx, buyer);
  return buyer;
}

/** Un remboursement fait chez le prestataire, sans demande : `payment` le constate. */
function refundedAtProvider(buyer: Paying, refundId: string, amountCents: number) {
  return recordCardEvent(ctx, (eventId) => ({
    kind: "refund",
    eventId,
    eventType: "refund.updated",
    providerRef: buyer.providerRef,
    refundId,
    amountCents,
    currency: "eur",
    status: "succeeded",
    createdAt: new Date(daysAgo(0)),
  }));
}

describe("Folie Events — les issues de remboursement", () => {
  it("un remboursement constaté se recopie sur la commande, avec sa société ; partiel, il ne l'annule pas", async () => {
    const buyer = await paidPurchase();

    await refundedAtProvider(buyer, "re_fe_1", PRICE_CENTS);

    expect(
      await ctx.prisma.folieEventOrderRefund.findUnique({
        where: { purchaseId: buyer.purchaseId },
      }),
    ).toMatchObject({
      legalEntityId: arcs,
      paidCents: 2 * PRICE_CENTS,
      refundedCents: PRICE_CENTS,
    });
    const purchase = await ctx.prisma.folieEventPurchase.findUniqueOrThrow({
      where: { id: buyer.purchaseId },
    });
    expect(purchase.state).toBe("paid");
    expect(
      await ctx.prisma.folieEventTicket.count({
        where: { purchaseId: buyer.purchaseId, state: "valid" },
      }),
    ).toBe(2);

    await refundedAtProvider(buyer, "re_fe_2", PRICE_CENTS);
    expect(
      await ctx.prisma.folieEventOrderRefund.findUnique({
        where: { purchaseId: buyer.purchaseId },
      }),
    ).toMatchObject({ paidCents: 2 * PRICE_CENTS, refundedCents: 2 * PRICE_CENTS });
  });

  it("la base refuse un remboursé au-delà de l'encaissé, et l'effacement de la projection", async () => {
    const buyer = await paidPurchase();
    await refundedAtProvider(buyer, "re_fe_1", PRICE_CENTS);

    await expect(
      ctx.prisma.folieEventOrderRefund.update({
        where: { purchaseId: buyer.purchaseId },
        data: { refundedCents: 3 * PRICE_CENTS },
      }),
    ).rejects.toThrow(/order_refund_within_paid/u);
    await expect(
      ctx.prisma.folieEventOrderRefund.delete({ where: { purchaseId: buyer.purchaseId } }),
    ).rejects.toThrow(/ne se supprime pas/u);
  });
});
