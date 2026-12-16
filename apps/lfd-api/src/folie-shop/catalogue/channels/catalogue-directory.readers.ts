import type { LocalizedText } from "../shared/domain/localized-text.js";

/** Une page d'une recherche. */
export interface DirectorySearch {
  /** Un morceau du nom français ou du code ; `null` : tout. */
  readonly search: string | null;
  readonly offset: number;
  readonly limit: number;
}

export interface DirectoryPage<T> {
  /** Combien la recherche en trouve, toutes pages comprises. */
  readonly total: number;
  readonly rows: readonly T[];
}

/** Un produit à choisir : de quoi le reconnaître et planifier ses tailles, rien de plus. */
export interface DirectoryProduct {
  readonly id: string;
  readonly name: LocalizedText;
  readonly category: { readonly id: string; readonly name: LocalizedText };
  /** Les codes des tailles de ses déclinaisons en service, dans l'ordre de la grille ; vide sans axe taille. */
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
  /** Par nom français ; ni archivé ni supprimé. */
  abstract find(search: DirectorySearch): Promise<DirectoryPage<DirectoryProduct>>;
}

/** **Chercher une catégorie** : un budget, une courbe et une couverture s'y posent. */
export abstract class CategoryDirectoryReader {
  /** Par nom français ; ni archivée ni supprimée. */
  abstract find(search: DirectorySearch): Promise<DirectoryPage<DirectoryCategory>>;
}
