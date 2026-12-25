import type { SaleUnit } from "@lfd/money";

import type { SeenGesture } from "../services/review-gestures-seen.js";

/** Un article du bon remis, tel qu'il est. */
export interface ReviewStateLine {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: SaleUnit;
  readonly orderedQuantity: number;
  /**
   * Un article payé ET offert : ses pièces offertes, comprises dans `orderedQuantity`
   * et dans `deliveredQuantity`. Absents sinon.
   */
  readonly orderedOfferedQuantity?: number;
  readonly offeredQuantity?: number;
  /** Tout le livré, articles à geste compris. */
  readonly deliveredQuantity: number;
  /** Le prix de la commande, jamais celui d'un geste. */
  readonly unitPriceMillicents: number;
}

/** Un complément « geste commercial » de la commande, et ce qui l'empêche d'être ramené. */
export interface ReviewMovableOrder {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly totalHtCents: number;
  readonly totalCents: number;
  readonly gestures: readonly SeenGesture[];
  /** La phrase du refus ; `null` : il se ramène. */
  readonly refusal: string | null;
}

/** Ce sur quoi la revue se rouvre : le livré, les gestes en place, ce qui reste à ramener. */
export interface DeliveredReviewState {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly noteNumber: string;
  readonly lines: readonly ReviewStateLine[];
  readonly noteGestures: readonly SeenGesture[];
  readonly movableGestureOrders: readonly ReviewMovableOrder[];
}

/**
 * **L'état vivant du bon remis**, que les bons de livraison publient pour
 * l'écran de « Revoir le bon remis ». Une lecture, sans verrou : elle ne dit
 * pas si la revue est possible, l'aperçu a le dernier mot. À part du guichet
 * (`DeliveredReviewDesk`), qui juge et écrit (ISP).
 */
export abstract class DeliveredReviewStateReader {
  /**
   * @throws {OrderNotFoundError} commande inconnue.
   * @throws {DeliveredCorrectionRefusedError} la commande n'a pas de bon remis.
   */
  abstract stateOf(orderId: string): Promise<DeliveredReviewState>;
}
