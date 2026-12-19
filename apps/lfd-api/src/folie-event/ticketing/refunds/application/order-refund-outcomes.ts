import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { OrderRefund } from "../domain/order-refund.js";
import { OrderRefundProjection } from "../domain/ports/order-refund.projection.js";

/** La position de `payment` sur une commande, après l'issue. */
export interface OrderRefundIssue {
  readonly purchaseId: string;
  readonly legalEntityId: string;
  readonly paidCents: number;
  readonly refundedCents: number;
}

/**
 * **Projeter une issue de remboursement** (`plan-e5.md`, § 6.1) — appelé par
 * `onRefundOutcome`, dans la transaction de `payment`, sous le verrou de la
 * commande. Toute issue recopie la position entière : un constat rejoué
 * réécrit la même ligne.
 */
@Injectable()
export class OrderRefundOutcomes {
  constructor(
    private readonly projection: OrderRefundProjection,
    private readonly clock: Clock,
  ) {}

  /**
   * @returns `true` : tout l'encaissé est rendu, la commande est remboursée.
   * @throws {InvalidOrderRefundError} une position incohérente.
   */
  async record(issue: OrderRefundIssue): Promise<boolean> {
    const refund = OrderRefund.project({ ...issue, at: this.clock.now() });
    await this.projection.record(refund);
    return refund.isComplete;
  }
}
