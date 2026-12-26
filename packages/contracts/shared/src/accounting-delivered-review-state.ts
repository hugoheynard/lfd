import type { DeliveredReviewPricedGestureView } from "./accounting-delivered-review-gestures.js";
import type { OrderSaleUnit as SaleUnit } from "./order.js";

/** Un article du bon remis, tel qu'il est : commandé, livré, son prix de commande. */
export interface DeliveredReviewStateLineView {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: SaleUnit;
  /** Des grammes pour un article au poids, comme le livré. */
  readonly orderedQuantity: number;
  /**
   * Un article payé ET offert : ses pièces offertes, comprises dans `orderedQuantity`
   * et dans `deliveredQuantity`. Absents sinon.
   */
  readonly orderedOfferedQuantity?: number;
  readonly offeredQuantity?: number;
  /** Tout le livré, articles à geste compris. */
  readonly deliveredQuantity: number;
  /** Le prix de la commande, HT, en millicentimes — jamais celui d'un geste. */
  readonly unitPriceMillicents: number;
}

/**
 * Un complément « geste commercial » de la commande, à ramener sur son bon
 * (`movedGestureOrders`). `refusal` : la phrase qui dit pourquoi il ne peut pas
 * l'être, `null` s'il le peut.
 */
export interface DeliveredReviewMovableOrderView {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly totalHtCents: number;
  readonly totalCents: number;
  /** Ses gestes, au prix qu'il facture ; ramenés, ils se réappliquent au prix de la commande. */
  readonly gestures: readonly DeliveredReviewPricedGestureView[];
  readonly refusal: string | null;
}

/**
 * `GET admin/accounting/adjustments/orders/:orderId/delivered-review/state` —
 * **ce sur quoi « Revoir le bon remis » se rouvre** : le livré et les gestes en
 * place, avec leurs motifs, et les compléments « geste » encore à ramener. Un
 * geste se renvoie dans `noteGestures` sans ses deux prix, que le serveur
 * refait. Sous `b2b_accounting_adjustments:read`.
 */
export interface DeliveredReviewStateView {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly noteNumber: string;
  readonly lines: readonly DeliveredReviewStateLineView[];
  readonly noteGestures: readonly DeliveredReviewPricedGestureView[];
  readonly movableGestureOrders: readonly DeliveredReviewMovableOrderView[];
}
