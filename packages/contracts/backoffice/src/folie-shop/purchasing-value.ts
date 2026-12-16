/**
 * Ce que les achats de la Folie Shop **coûtent** : les prix des commandes
 * fournisseur et les frais d'approche des conteneurs
 * (`documentation/folie-shop/plan-stock.md`, § 4.3, § 4.5), sous
 * `folie_shop_stock_value`. Tous les montants sont des entiers.
 */

/** Le prix d'une ligne, en unité mineure de la devise ; `null` : pas encore posé. */
export interface FolieShopPricedLineView {
  readonly lineId: string;
  readonly position: number;
  readonly pieces: number;
  readonly unitPriceMinor: number | null;
  readonly totalMinor: number | null;
}

/** `GET …/purchasing/order-prices/:id`. */
export interface FolieShopPurchaseOrderPricingView {
  readonly orderId: string;
  readonly reference: string;
  readonly currencyCode: string;
  /** L'exposant ISO 4217 : 2 pour le dollar, 0 pour le yen. */
  readonly exponent: number;
  readonly lines: readonly FolieShopPricedLineView[];
  /** `null` tant qu'une ligne n'a pas de prix. */
  readonly totalMinor: number | null;
}

/** `PUT …/purchasing/order-prices/:id/lines/:lineId` : le prix d'UNE pièce. */
export interface SetFolieShopUnitPricePayload {
  readonly unitPriceMinor: number;
}

export type FolieShopLandedCostKind =
  "freight" | "customs_duty" | "forwarding" | "insurance" | "other";

/** Comment un frais se répartit sur le contenu : à la valeur, ou au nombre de pièces. */
export type FolieShopLandedCostAllocation = "value" | "pieces";

/** Un frais d'approche, en centimes d'euro. */
export interface FolieShopLandedCostView {
  readonly id: string;
  readonly kind: FolieShopLandedCostKind;
  readonly amountCents: number;
  readonly invoiceReference: string | null;
  readonly allocation: FolieShopLandedCostAllocation;
  readonly addedAt: string;
  /** Connu après la réception : il a revalorisé le stock ; il s'annule, il ne se retire pas. */
  readonly late: boolean;
}

/** Un frais tardif annulé : il reste écrit, et ne compte plus. */
export interface FolieShopReversedLandedCostView extends FolieShopLandedCostView {
  readonly reversal: { readonly at: string; readonly reason: string };
}

/** `GET …/purchasing/shipment-costs/:shipmentId` : les frais qui comptent, sans les retirés. */
export interface FolieShopLandedCostsView {
  readonly shipmentId: string;
  readonly reference: string;
  readonly costs: readonly FolieShopLandedCostView[];
  /** Les frais tardifs annulés, hors de la somme. */
  readonly reversed: readonly FolieShopReversedLandedCostView[];
  readonly totalCents: number;
}

/** `POST …/purchasing/shipment-costs/:shipmentId`, et `…/late` une fois le conteneur réceptionné. */
export interface AddFolieShopLandedCostPayload {
  readonly kind: FolieShopLandedCostKind;
  readonly amountCents: number;
  readonly invoiceReference: string | null;
  readonly allocation: FolieShopLandedCostAllocation;
}

/** `POST …/purchasing/shipment-costs/:shipmentId/:costId/reverse` : un frais tardif seulement. */
export interface ReverseFolieShopLandedCostPayload {
  readonly reason: string;
}
