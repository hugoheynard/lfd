import type { FolieShopLocalizedText } from "./catalogue-text.js";

/**
 * Ce que les achats de la Folie Shop proposent à choisir du catalogue
 * (`documentation/folie-shop/plan-stock.md`, § 10.3 bis), sous leur seul droit
 * `folie_shop_purchasing`. Par nom, une page à la fois : `?search=&offset=&limit=`.
 */
interface FolieShopDirectoryPage<T> {
  /** Combien la recherche en trouve, toutes pages comprises. */
  readonly total: number;
  readonly rows: readonly T[];
}

export interface FolieShopDirectoryCategoryView {
  readonly id: string;
  readonly name: FolieShopLocalizedText;
}

/** Ni archivé ni supprimé. */
export interface FolieShopDirectoryProductView {
  readonly id: string;
  readonly name: FolieShopLocalizedText;
  readonly category: FolieShopDirectoryCategoryView;
  /** Les codes des tailles en service, dans l'ordre de la grille ; vide sans axe taille. */
  readonly sizes: readonly string[];
}

/** `GET …/purchasing/products`. */
export type FolieShopDirectoryProductsView = FolieShopDirectoryPage<FolieShopDirectoryProductView>;

/** `GET …/purchasing/categories`. */
export type FolieShopDirectoryCategoriesView =
  FolieShopDirectoryPage<FolieShopDirectoryCategoryView>;
