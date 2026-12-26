import type { SaleUnit } from "@lfd/money";

import type { OrderLineOptionChoice } from "../value-objects/order-line-options.js";
import type { OrderRateAmounts } from "../value-objects/order-rate-amounts.js";

/** Une ligne de commande figée, telle que le bon de livraison la recopie. */
export interface DeliveryNoteOrderLine {
  readonly sku: string;
  readonly productName: string;
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  /** Des pièces, ou des grammes si `saleUnit = weight`. */
  readonly quantity: number;
  /** L'unité figée à la passation, que le BL recopie (`vente-au-poids.md`, P5). */
  readonly saleUnit: SaleUnit;
  readonly lineTotalCents: number;
  readonly unitPriceTtcCents: number | null;
  readonly lineTotalTtcCents: number | null;
  readonly pickupDiscountEligible: boolean;
  /** Les options figées de la ligne (« dont 2 tranchés ») ; absent ou `[]` = aucune. */
  readonly optionChoices?: readonly OrderLineOptionChoice[];
  /**
   * Offerte par une offre cadeau. Un article payé ET offert a deux lignes ; elles
   * ne s'additionnent jamais.
   */
  readonly gift?: boolean;
}

/** Une valeur JSON écrite sur la commande, transmise sans être lue. */
export type DeliveryNoteOrderJson =
  | string
  | number
  | boolean
  | null
  | readonly DeliveryNoteOrderJson[]
  | { readonly [key: string]: DeliveryNoteOrderJson | undefined };

/**
 * Les totaux d'une commande, tels que le bon de livraison les recopie (plan
 * plan E4a (`documentation/commandes/bon-de-livraison.md`)) : les colonnes
 * d'`orders` telles qu'écrites, JSON compris, sans interprétation.
 */
export interface DeliveryNoteOrderTerms {
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly voucherDiscountCents: number;
  readonly deliveryFeeCents: number;
  readonly deliveryVatMode: string | null;
  readonly lateFeeCents: number;
  readonly lateFeeAdjustment: DeliveryNoteOrderJson | null;
  readonly vatShares: DeliveryNoteOrderJson | null;
  readonly vatCents: number;
  readonly totalCents: number;
  /**
   * Les TTC figés des termes d'une commande `exact_ht` (plan
   * `documentation/pricing/centime-et-tva/le-ttc-fait-foi.md`, § 7) ; `null` pour
   * une commande `line_ht` — la méthode se lit là.
   */
  readonly ttcTerms: DeliveryNoteOrderTtcTerms | null;
}

/** Les TTC de la remise retrait, du bon imputé et du port. */
export interface DeliveryNoteOrderTtcTerms {
  readonly discountCents: number;
  readonly voucherCents: number;
  readonly deliveryFeeCents: number;
  /** La part figée de chaque taux ; `null` pour une commande d'avant la colonne. */
  readonly byRate: readonly OrderRateAmounts[] | null;
}

/** Une commande confirmée par un arrêt du plan, vue du bon de livraison. */
export interface DeliveryNoteOrder {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly lines: readonly DeliveryNoteOrderLine[];
  readonly terms: DeliveryNoteOrderTerms;
}

/**
 * **Ce que le bon de livraison lit d'une commande** (plan
 * plan E1 (`documentation/commandes/bon-de-livraison.md`), § 6) — port de
 * lecture DÉCLARÉ par les commandes, qui possèdent `orders` et `order_lines`,
 * et implémenté dans `lafoliecoffee/orders/infrastructure/`. `lafoliecoffee/delivery-notes/` ne lit
 * jamais ces tables en Prisma direct ; aucune porte ne le tient à l'intérieur
 * de `b2b` (vérifié le 2026-10-24) : c'est la relecture qui le vérifie.
 */
export abstract class OrderLinesForDeliveryNote {
  /**
   * Les commandes de `orderIds` que l'arrêt de `closedAt` a confirmées —
   * `status = confirmed` et `confirmedAt = closedAt`, le marqueur que
   * `releaseFromPlan` lit déjà (plan E1, § 6, bloquant 3). Une commande que
   * `planWhere` a écartée, ou confirmée par un autre arrêt, n'y est pas.
   */
  abstract confirmedByPlan(
    orderIds: readonly string[],
    closedAt: Date,
  ): Promise<readonly DeliveryNoteOrder[]>;
}
