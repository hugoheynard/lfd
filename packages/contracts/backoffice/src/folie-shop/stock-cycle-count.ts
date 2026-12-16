import type { FolieShopArticleLabelView } from "./article-label.js";

/**
 * L'inventaire tournant de la Folie Shop et les étagères trouvées vides
 * (`documentation/folie-shop/plan-stock.md`, § 10.4), sous le droit
 * `folie_shop_stock`. La classe d'un article se lit, jamais le coût qui l'a
 * donnée.
 */

/** La part d'un article dans les ventes : `A`, les plus vendus ; `C`, le reste. */
export type FolieShopItemClass = "A" | "B" | "C";

/** `GET` et `PUT …/stock/cycle-counts/cadence` : tous les combien de mois, par classe. */
export interface FolieShopCountCadenceView {
  readonly aMonths: number;
  readonly bMonths: number;
  readonly cMonths: number;
}

/** Une étagère où on attendait des pièces, et qui était vide. */
export interface FolieShopShelfDoubtView {
  readonly binId: string;
  readonly binCode: string;
  readonly raisedAt: string;
}

/** Un article à compter. */
export interface FolieShopCycleCountLineView {
  readonly sku: string;
  readonly itemClass: FolieShopItemClass;
  /** Les pièces que le système croit dans l'entrepôt. */
  readonly pieces: number;
  /** Un jour de Paris (`AAAA-MM-JJ`) ; `null` : jamais compté. */
  readonly lastCountedOn: string | null;
  /** Le jour où il fallait le recompter ; `null` : jamais compté. */
  readonly dueOn: string | null;
  readonly doubt: FolieShopShelfDoubtView | null;
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/stock/cycle-counts/warehouses/:id` : le plus pressé d'abord. */
export interface FolieShopCycleCountListView {
  readonly warehouse: { readonly id: string; readonly name: string };
  /** Tout ce qui est à compter, la liste du jour comprise. */
  readonly dueCount: number;
  readonly lines: readonly FolieShopCycleCountLineView[];
}

/** `POST …/stock/cycle-counts/open` : 200 articles au plus. */
export interface OpenFolieShopCycleCountPayload {
  readonly warehouseId: string;
  readonly skus: readonly string[];
}

/** `POST …/stock/doubts` : `locationId` est l'entrepôt qui porte l'étagère. */
export interface RaiseFolieShopStockDoubtPayload {
  readonly locationId: string;
  readonly binId: string;
  readonly sku: string;
}
