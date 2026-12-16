import type { StockDayRange } from "./stock-valuation.reader.js";

/** Des pièces vendues et ce qu'elles avaient coûté, en positif. */
export interface SoldCost {
  readonly pieces: number;
  readonly costMillicents: bigint;
}

export interface SalesCost {
  readonly sku: string;
  /** Les commandes en ligne expédiées (`sale`). */
  readonly online: SoldCost;
  /** Les ventes de boutique saisies (`shop_sales`). */
  readonly shops: SoldCost;
  readonly total: SoldCost;
}

/**
 * **Ce que les pièces vendues avaient coûté**, par SKU et par période
 * (`plan-stock.md`, § 9.3). Le prix de vente n'est pas au stock : la marge se
 * calcule chez qui connaît les deux.
 */
export abstract class SalesCostReader {
  /** Par SKU ; un article qui ne s'est pas vendu n'a pas d'entrée. */
  abstract costsOver(days: StockDayRange): Promise<readonly SalesCost[]>;
}
