import type { LocalizedText } from "../shared/domain/localized-text.js";

/** Une page d'une recherche. */
export interface DirectorySearch {
  /** Un morceau du nom français ou du code ; `null` : tout. */
  readonly search: string | null;
  readonly offset: number;
  readonly limit: number;
}

/** Une recherche de produits ; les archivés ne s'y trouvent que si on les demande. */
export interface ProductDirectorySearch extends DirectorySearch {
  readonly withArchived: boolean;
}

export interface DirectoryPage<T> {
  /** Combien la recherche en trouve, toutes pages comprises. */
  readonly total: number;
  readonly rows: readonly T[];
}

/** Un produit à choisir : de quoi le reconnaître et planifier ses tailles, rien de plus. */
export interface DirectoryProduct {
  readonly id: string;
  /** Ce qui départage deux produits du même nom. */
  readonly code: string;
  readonly name: LocalizedText;
  /** Il a vendu, il ne se vend plus : il sert de référence, jamais d'assortiment. */
  readonly archived: boolean;
  readonly category: { readonly id: string; readonly name: LocalizedText };
  /**
   * Les codes de ses tailles, dans l'ordre de la grille ; vide sans axe taille.
   * Celles en service ; pour un archivé, toutes celles qu'il a eues, arrêtées
   * comprises.
   */
  readonly sizes: readonly string[];
}

export interface DirectoryCategory {
  readonly id: string;
  readonly name: LocalizedText;
}

/**
 * **Chercher un produit à planifier** (`plan-stock.md`, § 10.3 bis) : les
 * achats choisissent un produit sans demander le droit du catalogue. Ni prix,
 * ni fiche, ni image.
 */
export abstract class ProductDirectoryReader {
  /** Par nom français ; jamais un supprimé. */
  abstract find(search: ProductDirectorySearch): Promise<DirectoryPage<DirectoryProduct>>;
}

/** **Chercher une catégorie** : un budget, une courbe et une couverture s'y posent. */
export abstract class CategoryDirectoryReader {
  /** Par nom français ; ni archivée ni supprimée. */
  abstract find(search: DirectorySearch): Promise<DirectoryPage<DirectoryCategory>>;
}
