import type { OrderRefund, OrderRefundSnapshot } from "../../domain/order-refund.js";
import { OrderRefundProjection } from "../../domain/ports/order-refund.projection.js";
import { WholePurchaseRefunds } from "../../domain/ports/whole-purchase-refunds.reader.js";

/** La projection, en mémoire : une ligne par commande, la dernière issue gagne. */
export class RecordedRefunds extends OrderRefundProjection {
  readonly rows = new Map<string, OrderRefundSnapshot>();

  record(refund: OrderRefund): Promise<void> {
    const row = refund.snapshot();
    this.rows.set(row.purchaseId, row);
    return Promise.resolve();
  }
}

/** Les commandes qu'une décision rembourse en entier. */
export class WholeRefunds extends WholePurchaseRefunds {
  readonly purchases = new Set<string>();

  isWholePurchaseRefunded(purchaseId: string): Promise<boolean> {
    return Promise.resolve(this.purchases.has(purchaseId));
  }
}
