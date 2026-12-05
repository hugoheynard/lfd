import type { OrderOfferedValue } from "../value-objects/order-offer.js";

/**
 * **La valeur d'une commande offerte suit son livré corrigé** — port
 * d'ÉCRITURE que la commande déclare, et que le livré corrigé des bons de
 * livraison appelle dans son unité de travail, sous le verrou de la commande.
 *
 * Une offerte (ou une commande interne) ne doit rien : son bon de livraison
 * garde un total nul, et ce qui a changé, c'est ce qu'elle VAUT. La valeur
 * gardée (`offered_total_cents`, `offered_vat_*`) est relue par le régime
 * fiscal des cadeaux ; elle se recompose sur ce qui est vraiment parti.
 */
export abstract class OrderOfferedValueRevaluation {
  /**
   * Réécrit la valeur offerte d'une commande offerte ou interne.
   *
   * @throws {TechnicalError} la commande n'est pas offerte : rien n'est écrit.
   */
  abstract revalue(orderId: string, value: OrderOfferedValue): Promise<void>;
}
