import type { FolieShopArticleLabelView } from "./article-label.js";

/**
 * Les ventes des boutiques, saisies, et les écarts qu'elles ouvrent
 * (`plan-stock.md`, § 8) : `/folie-shop/admin/stock/shop-sales` et
 * `…/stock/discrepancies`. Des pièces, aucun montant.
 */

/** Des pièces vendues d'un article. */
export interface FolieShopSoldPiecesView {
  readonly sku: string;
  /** Ce que la caisse dit. */
  readonly quantity: number;
  /** Ce que le stock en a pu sortir. */
  readonly posted: number;
  /** Vendues alors que le stock les croyait absentes : un écart ouvert. */
  readonly missing: number;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** Une ligne vendue ; celle d'un kit virtuel sort ses composants, pas le kit. */
export interface FolieShopShopSalesLineView extends FolieShopSoldPiecesView {
  /** Ce qu'un kit virtuel a fait sortir ; vide pour un article ordinaire. */
  readonly components: readonly FolieShopSoldPiecesView[];
}

/** `GET …/stock/shop-sales?locationId=` et `GET …/stock/shop-sales/:id`. */
export interface FolieShopShopSalesView {
  readonly id: string;
  readonly shop: { readonly id: string; readonly name: string };
  /** Le jour de Paris des ventes, `AAAA-MM-JJ`. */
  readonly soldOn: string;
  /** Il s'ajoute à un lot déjà saisi pour ce jour. */
  readonly supplement: boolean;
  readonly recordedBy: string;
  readonly recordedAt: string;
  readonly lines: readonly FolieShopShopSalesLineView[];
  /** Les promesses que ces ventes ont relâchées, par leur nom. */
  readonly releasedHolders: readonly string[];
}

/** `POST …/stock/shop-sales` : 1000 articles au plus, chacun une fois. */
export interface RecordFolieShopShopSalesPayload {
  readonly locationId: string;
  readonly soldOn: string;
  readonly supplement: boolean;
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
}

/** `GET …/stock/discrepancies` : par emplacement, puis par SKU. */
export interface FolieShopStockDiscrepancyView {
  readonly id: string;
  readonly locationId: string;
  readonly locationName: string;
  readonly sku: string;
  readonly pieces: number;
  readonly openedAt: string;
  readonly origins: readonly {
    readonly shopSalesId: string;
    readonly soldOn: string;
    readonly pieces: number;
  }[];
  readonly article: FolieShopArticleLabelView | null;
}

/** `POST …/stock/discrepancies/count`. `skus` à `null` : tous les articles en écart de la boutique. */
export interface CountFolieShopDiscrepanciesPayload {
  readonly locationId: string;
  readonly skus: readonly string[] | null;
}
