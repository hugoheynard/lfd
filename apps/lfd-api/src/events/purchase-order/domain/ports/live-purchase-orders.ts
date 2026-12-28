import type { LivePurchaseOrder } from "../../../event/domain/entities/event-order-book.js";

/** Les bons en vigueur d'une commande : ce qui empêche de la retirer. */
export abstract class LivePurchaseOrders {
  abstract ofOrder(orderId: string): Promise<readonly LivePurchaseOrder[]>;
}
