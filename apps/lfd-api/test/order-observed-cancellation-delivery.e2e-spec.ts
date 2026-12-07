/**
 * **L'annulation constatée d'une livraison posée sur une tournée**
 * (`le-pointage-et-les-rattrapages.md` V1, § 30) : une tournée ne refuse pas
 * le constat, elle est prévenue (`ObservedOrderRoundDesk`). Sur une tournée
 * partie, l'arrêt se clôt « commande annulée » ; sur une tournée du jour au
 * dépôt, rien n'est touché — le bac est peut-être dans le véhicule — et la
 * répartition est prévenue par la cloche.
 *
 * Elle prouve aussi qu'un arrêt existe AVANT l'inscription : une livraison
 * passée se compose dès qu'elle est attendue ce jour-là (`AssignDeliveryStopHandler`).
 */
import { OrderStatus } from "../src/platform/database/client/client.js";
import { bootstrapE2e, serviceDay, type E2eContext } from "./e2e-harness.js";
import { ADMIN_VERIFIER_OVERRIDE, forgetCustomer } from "./delivery-rounds-scene.js";
import { composedOrder, declareBins, depart, loadBin } from "./delivery-loading-scene.js";
import type { ObservedCancellationSeen } from "../src/lafoliecoffee/orders/cancellation/domain/services/observed-cancellation.js";
import {
  cancellationRowOf,
  closeObserved,
  previewObserved,
} from "./order-observed-cancellation-scene.js";

const DAY = serviceDay();

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  forgetCustomer();
});

/** Le `seen` que l'aperçu montre — la suite attend une commande constatable. */
async function seenOf(orderId: string): Promise<ObservedCancellationSeen> {
  const preview = await previewObserved(ctx, orderId, "not_delivered_by_us");
  if (preview.kind !== "closable") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  return preview.outcome.seen;
}

describe("une livraison sur une tournée du jour au dépôt, son bac chargé", () => {
  it("le constat passe, la tournée n'est pas touchée, la répartition est prévenue", async () => {
    const { roundId, stopId, order } = await composedOrder(ctx, DAY, "Kangoo");
    const [binId = ""] = await declareBins(ctx, order.id, 1);
    await loadBin(ctx, roundId, { binId }).expect(204);
    const seen = await seenOf(order.id);

    await closeObserved(ctx, {
      orderId: order.id,
      cause: "not_delivered_by_us",
      keptOrderId: null,
      notifyCustomer: false,
      seen,
    });
    await ctx.drain();

    expect((await cancellationRowOf(ctx, order.id)).status).toBe(OrderStatus.cancelled);
    const stop = await ctx.prisma.deliveryRoundStop.findUniqueOrThrow({ where: { id: stopId } });
    expect({ removedAt: stop.removedAt, closedAt: stop.closedAt }).toEqual({
      removedAt: null,
      closedAt: null,
    });
    expect(
      await ctx.prisma.deliveryBinLoad.count({ where: { binId, loadedAt: { not: null } } }),
    ).toBe(1);
    expect(
      await ctx.prisma.staffNotification.count({
        where: { kind: "delivery.observed_order_on_round" },
      }),
    ).toBeGreaterThan(0);
  });
});

describe("une livraison sur une tournée partie, arrêt ouvert", () => {
  it("le constat clôt l'arrêt « commande annulée », et la commande est annulée", async () => {
    const { roundId, stopId, order } = await composedOrder(ctx, DAY, "Kangoo");
    const [binId] = await declareBins(ctx, order.id, 1);
    const seen = await seenOf(order.id);
    await loadBin(ctx, roundId, { binId: binId ?? "" }).expect(204);
    expect((await depart(ctx, roundId)).status).toBe(204);

    await closeObserved(ctx, {
      orderId: order.id,
      cause: "not_delivered_by_us",
      keptOrderId: null,
      notifyCustomer: false,
      seen,
    });

    expect((await cancellationRowOf(ctx, order.id)).status).toBe(OrderStatus.cancelled);
    const stop = await ctx.prisma.deliveryRoundStop.findUniqueOrThrow({ where: { id: stopId } });
    expect(stop.closedAt).not.toBeNull();
    expect(stop.removedAt).toBeNull();
  });
});
