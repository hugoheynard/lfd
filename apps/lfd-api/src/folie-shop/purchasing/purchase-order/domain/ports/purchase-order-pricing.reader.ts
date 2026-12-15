/** Le prix d'une ligne et son total, en unité mineure de la devise ; `null` : pas encore posé. */
export interface PricedLineView {
  readonly lineId: string;
  readonly position: number;
  readonly pieces: number;
  readonly unitPriceMinor: number | null;
  readonly totalMinor: number | null;
}

/**
 * Les prix d'une commande, dans SA devise : le prix fournisseur reste écrit
 * dans sa devise, et l'exposant dit comment le lire (`plan-stock.md`, § 4.6).
 */
export interface PurchaseOrderPricingView {
  readonly orderId: string;
  readonly reference: string;
  readonly currencyCode: string;
  readonly exponent: number;
  readonly lines: readonly PricedLineView[];
  /** `null` tant qu'une ligne n'a pas de prix. */
  readonly totalMinor: number | null;
}

/**
 * Le port de **lecture des prix** d'une commande, sous `folie_shop_stock_value`
 * (`plan-stock.md`, § 2) : à part de la lecture des achats, pour que le
 * coût ne se lise qu'avec son droit.
 */
export abstract class PurchaseOrderPricingReader {
  abstract pricingOf(id: string): Promise<PurchaseOrderPricingView | null>;
}
