/**
 * **Une commande engagée ne se constate pas annulée** (`plan-pointage-avant-facture.md`,
 * § 29 V1) : la règle garde le refus de l'engagement comptable — la sortie est
 * l'avoir. Sur la scène de l'annulation au compte (horloge fixe, facture du
 * mois émise par sa vraie route).
 */
import { OrderNotCancellableError } from "../src/lafoliecoffee/orders/cancellation/domain/errors/order-cancellation-errors.js";
import type { E2eContext } from "./e2e-harness.js";
import {
  accountOrder,
  bootAccountScene,
  collectionStateOf,
  entity,
  issueRequest,
  payer,
  resetAccountScene,
} from "./order-account-cancel-scene.js";
import {
  cancellationRowOf,
  closeObserved,
  previewObserved,
} from "./order-observed-cancellation-scene.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootAccountScene();
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await resetAccountScene();
});

describe("une commande au compte facturée", () => {
  it("l'aperçu et le geste refusent `invoiced`, rien ne bouge", async () => {
    const entityId = await entity();
    const placed = await accountOrder(await payer(entityId));
    await issueRequest(entityId).expect(200);
    const before = await cancellationRowOf(ctx, placed.id);

    await expect(previewObserved(ctx, placed.id, "not_delivered_by_us")).resolves.toMatchObject({
      kind: "refused",
      code: "orders.cancel.invoiced",
    });
    const refusal = await closeObserved(ctx, {
      orderId: placed.id,
      cause: "not_delivered_by_us",
      keptOrderId: null,
      notifyCustomer: false,
      seen: { regime: "account", totalCents: placed.totalCents, capturedCents: 0 },
    }).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(OrderNotCancellableError);
    expect(await cancellationRowOf(ctx, placed.id)).toEqual(before);
    expect(await collectionStateOf(placed.id)).not.toBe("cancelled");
  });
});
