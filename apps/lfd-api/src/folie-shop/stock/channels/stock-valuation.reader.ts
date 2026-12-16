/** Des jours de Paris, bornes comprises. */
export interface StockDayRange {
  readonly from: string;
  readonly to: string;
}

/** Des pièces et leur valeur, signées comme au registre : ce qui sort est négatif. */
export interface StockAmount {
  readonly pieces: number;
  readonly valueMillicents: bigint;
}

/**
 * Ce qui a fait bouger la valeur du stock sur une période.
 *
 * 🔴 `opening + entries + exits + losses + revaluations = closing`, au
 * millicentime et à la pièce : les déplacements s'annulent, et un écart de
 * coût n'entre pas dans le stock.
 */
export interface StockFlow {
  readonly opening: StockAmount;
  /**
   * Les achats reçus, les retours clients, un inventaire qui trouve des pièces en
   * plus, et les kits assemblés, ou les composants d'un kit défait.
   */
  readonly entries: StockAmount;
  /** Les ventes, les retours au fournisseur, et l'autre côté d'un assemblage, pour la même valeur. */
  readonly exits: StockAmount;
  /** Les pertes déclarées ou en route, et ce qu'un inventaire n'a pas retrouvé. */
  readonly losses: StockAmount;
  /** Un coût connu après la réception : aucune pièce ne bouge. */
  readonly revaluationsMillicents: bigint;
  readonly closing: StockAmount;
  /** `closing − opening`. */
  readonly variationMillicents: bigint;
  /** Les coûts que le stock n'a pas pris : positif, la période coûte plus. */
  readonly costVariancesMillicents: bigint;
}

export interface StockItemFlow extends StockFlow {
  readonly sku: string;
}

/**
 * La valeur du stock sur une période. `totals.costVariancesMillicents` peut
 * dépasser la somme des articles : un coût que rien ne pouvait porter n'a pas
 * d'article.
 */
export interface StockValuation {
  readonly totals: StockFlow;
  /** Par SKU : ceux qui ont tenu de la valeur, bougé, ou coûté sur la période. */
  readonly items: readonly StockItemFlow[];
}

/**
 * **Ce que vaut le stock, et pourquoi il a changé** (`plan-stock.md`, § 9.3,
 * § 11), pour la comptabilité et l'analytics. Lu au registre, qui ne se
 * réécrit pas : une période finie rend toujours la même réponse.
 */
export abstract class StockValuationReader {
  /** Refuse dans les mots du stock une période à l'envers ou à venir. */
  abstract valuationOver(days: StockDayRange): Promise<StockValuation>;
}
