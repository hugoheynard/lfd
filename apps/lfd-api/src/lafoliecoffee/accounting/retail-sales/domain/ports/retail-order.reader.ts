import type { RetailOrder, RetailOrderMoney } from "../services/retail-order.js";

/** La commande, telle que la vente la juge. */
export abstract class RetailOrderReader {
  /** `null` : elle n'existe pas. */
  abstract orderOf(orderId: string): Promise<RetailOrder | null>;
}

/** Son argent, lu au bloc `payment` : à part, il ne se lit que sur une vente possible. */
export abstract class RetailOrderMoneyReader {
  /** @throws {RefundPaymentUnknownError} un remboursement sans paiement connu. */
  abstract moneyOf(orderId: string): Promise<RetailOrderMoney>;
}
