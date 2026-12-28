import type { OrderRefund } from "../order-refund.js";

/**
 * **La projection des issues de remboursement** (`plan-e5.md`, § 6.1), dans la
 * transaction de `payment`. Une écriture nue, et c'est voulu : `payment` tient
 * l'argent et recalcule sa position à chaque issue, la billetterie la recopie
 * entière ; un chargement puis une sauvegarde n'y garderaient aucun invariant
 * de plus.
 */
export abstract class OrderRefundProjection {
  abstract record(refund: OrderRefund): Promise<void>;
}
