import type { FolieShopArticleLabelView } from "./article-label.js";
import type { FolieShopStockLocationKind } from "./stock.js";

/**
 * Ce que vaut le stock de la Folie Shop (`documentation/folie-shop/plan-stock.md`,
 * § 9.3) : `/folie-shop/admin/stock-value/…`, sous le droit
 * `folie_shop_stock_value`. Les millicentimes d'euro sont en texte : un entier
 * exact, sans plafond. Les listes sont paginées (`offset`, `limit` ≤ 200), et
 * les totaux portent sur tout, pas sur la page.
 */

/** Des pièces et leur valeur, signées comme au registre : ce qui sort est négatif. */
export interface FolieShopStockAmountView {
  readonly pieces: number;
  readonly valueMillicents: string;
}

/** La part d'un emplacement. */
export interface FolieShopLocationValueView extends FolieShopStockAmountView {
  readonly locationId: string;
  readonly locationName: string;
  readonly locationKind: FolieShopStockLocationKind;
}

/** Un article et sa valeur. `article` : `null` si le catalogue ne connaît pas ce SKU. */
export interface FolieShopItemAmountView extends FolieShopStockAmountView {
  readonly sku: string;
  readonly article: FolieShopArticleLabelView | null;
}

export interface FolieShopHeldItemValueView extends FolieShopItemAmountView {
  readonly locations: readonly FolieShopLocationValueView[];
}

/** `GET …/stock-value/current`. */
export interface FolieShopCurrentStockValueView {
  readonly total: FolieShopStockAmountView;
  readonly locations: readonly FolieShopLocationValueView[];
  readonly count: number;
  readonly items: readonly FolieShopHeldItemValueView[];
}

/** `GET …/stock-value/items/:sku`. Un SKU jamais entré ne vaut rien, ce n'est pas un refus. */
export interface FolieShopItemStockValueView extends FolieShopHeldItemValueView {
  /** Sans pièce, le dernier coût connu ; `null` : l'article n'a jamais eu de coût. */
  readonly averageMillicents: string | null;
}

/** `GET …/stock-value/past?day=` : à la fin d'un jour de Paris fini. */
export interface FolieShopPastStockValueView {
  readonly day: string;
  readonly total: FolieShopStockAmountView;
  readonly count: number;
  readonly items: readonly FolieShopItemAmountView[];
}

/**
 * Ce qui a fait bouger la valeur : `opening + entries + exits + losses +
 * revaluations = closing`, au millicentime.
 */
export interface FolieShopStockFlowView {
  readonly opening: FolieShopStockAmountView;
  readonly entries: FolieShopStockAmountView;
  readonly exits: FolieShopStockAmountView;
  readonly losses: FolieShopStockAmountView;
  readonly revaluationsMillicents: string;
  readonly closing: FolieShopStockAmountView;
  readonly variationMillicents: string;
  /** Les coûts que le stock n'a pas pris : positif, la période coûte plus. */
  readonly costVariancesMillicents: string;
}

export interface FolieShopItemFlowView extends FolieShopStockFlowView {
  readonly sku: string;
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/stock-value/period?from=&to=` : des jours de Paris, bornes comprises. */
export interface FolieShopStockPeriodView {
  readonly from: string;
  readonly to: string;
  readonly totals: FolieShopStockFlowView;
  readonly count: number;
  readonly items: readonly FolieShopItemFlowView[];
}

/** Des pièces vendues et ce qu'elles avaient coûté, en positif. */
export interface FolieShopSoldCostView {
  readonly pieces: number;
  readonly costMillicents: string;
}

export interface FolieShopItemSoldCostView {
  readonly sku: string;
  readonly article: FolieShopArticleLabelView | null;
  readonly online: FolieShopSoldCostView;
  readonly shops: FolieShopSoldCostView;
  readonly total: FolieShopSoldCostView;
}

/** `GET …/stock-value/sales-costs?from=&to=`. Jamais une marge : le stock ne connaît pas les prix. */
export interface FolieShopSalesCostsView {
  readonly from: string;
  readonly to: string;
  readonly online: FolieShopSoldCostView;
  readonly shops: FolieShopSoldCostView;
  readonly total: FolieShopSoldCostView;
  readonly count: number;
  readonly items: readonly FolieShopItemSoldCostView[];
}

/** Le document qui a écrit une perte ou un écart. */
export interface FolieShopSourceDocumentView {
  readonly kind:
    | "receipt"
    | "transfer"
    | "count"
    | "write_off"
    | "shipment"
    | "supplier_invoice"
    | "supplier_return";
  readonly id: string;
  readonly reference: string;
}

export interface FolieShopStockSourceView {
  readonly type: string;
  readonly id: string;
  /** `null` : introuvable. */
  readonly document: FolieShopSourceDocumentView | null;
}

/** Des pièces perdues. `count_adjust` : ce qu'un inventaire n'a pas retrouvé. */
export interface FolieShopStockLossView extends FolieShopItemAmountView {
  readonly id: string;
  readonly occurredAt: string;
  readonly locationId: string;
  readonly locationName: string;
  readonly reason: "write_off" | "count_adjust";
  readonly source: FolieShopStockSourceView;
}

/** `GET …/stock-value/losses?from=&to=`, de la plus ancienne à la plus récente. */
export interface FolieShopStockLossesView {
  readonly from: string;
  readonly to: string;
  readonly total: FolieShopStockAmountView;
  readonly count: number;
  readonly items: readonly FolieShopStockLossView[];
}

export interface FolieShopCostVarianceView {
  readonly id: string;
  readonly occurredAt: string;
  /** `null` : aucun article ne pouvait porter ce coût. */
  readonly sku: string | null;
  readonly amountMillicents: string;
  readonly source: FolieShopStockSourceView;
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/stock-value/variances?from=&to=`, du plus ancien au plus récent. */
export interface FolieShopCostVariancesView {
  readonly from: string;
  readonly to: string;
  readonly totalMillicents: string;
  readonly count: number;
  readonly items: readonly FolieShopCostVarianceView[];
}
