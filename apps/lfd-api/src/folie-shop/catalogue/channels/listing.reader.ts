import type { LocalizedText } from "../shared/domain/localized-text.js";
import type { Fibre } from "../product/domain/value-objects/composition.js";
import type { Fit } from "../product/domain/value-objects/fit.js";

/** Le tri d'une liste : les plus récents d'abord, ou par prix « à partir de ». */
export type ListingSort = "newest" | "price_asc" | "price_desc";

/**
 * Ce qu'on liste. Une catégorie liste ses produits à ELLE, sans ceux de ses
 * sous-catégories (décidé au lot C8 : le plan ne le demande pas, et une page
 * de catégorie parente se compose des listes de ses enfants si la boutique
 * le veut). Une collection peut aussi se trier dans l'ordre choisi.
 */
export type ListingScope =
  | { readonly kind: "category"; readonly categoryId: string; readonly sort: ListingSort }
  | {
      readonly kind: "collection";
      readonly collectionId: string;
      readonly sort: ListingSort | "chosen";
    };

/**
 * Les filtres : plusieurs valeurs d'un même filtre s'ajoutent (« M ou L »),
 * deux filtres se croisent (« M et vert ») sur UNE déclinaison. Une liste
 * vide ne filtre pas.
 */
export interface ListingFilters {
  readonly sizeCodes: readonly string[];
  readonly colourIds: readonly string[];
  readonly fibres: readonly Fibre[];
  /** Par libellé français : un format est propre à chaque produit. */
  readonly formats: readonly string[];
  readonly fits: readonly Fit[];
  /** Bornes comprises, TTC en centimes ; `null` : ouverte. */
  readonly minPriceCents: number | null;
  readonly maxPriceCents: number | null;
}

export interface ListingQuery {
  readonly scope: ListingScope;
  readonly filters: ListingFilters;
  /** `offset` ≥ 0, `limit` de 1 à `LISTING_PAGE_MAX`. */
  readonly page: { readonly offset: number; readonly limit: number };
}

/** La plus grande page qu'on sert. */
export const LISTING_PAGE_MAX = 100;

/** Un produit dans une liste : de quoi dessiner sa vignette. */
export interface ProductCard {
  readonly productId: string;
  readonly slug: string;
  readonly name: LocalizedText;
  /** Le plus bas et le plus haut des prix de ses déclinaisons en ligne, TTC en centimes. */
  readonly fromPriceCents: number;
  readonly toPriceCents: number;
  /** La première image de la couleur par défaut, sinon de la galerie générale. */
  readonly imageUrl: string | null;
  /** Les couleurs en vente, pour les pastilles. */
  readonly colourIds: readonly string[];
}

/** Le compte d'une valeur de filtre : combien de produits on verrait en la cochant. */
export interface FacetCount<V> {
  readonly value: V;
  readonly products: number;
}

/**
 * Les comptes de chaque filtre. Celui d'une valeur applique tous les AUTRES
 * filtres, pas le sien : cocher « M » laisse voir « L (8) ».
 */
export interface ListingFacets {
  /** Dans l'ordre des grilles. */
  readonly sizes: readonly FacetCount<string>[];
  readonly colours: readonly FacetCount<{
    readonly id: string;
    readonly name: LocalizedText;
    readonly hex: string;
  }>[];
  readonly fibres: readonly FacetCount<{ readonly code: Fibre; readonly label: string }>[];
  readonly formats: readonly FacetCount<string>[];
  readonly fits: readonly FacetCount<{ readonly code: Fit; readonly label: string }>[];
  /** La fourchette des prix sous les autres filtres ; `null` : aucun produit. */
  readonly price: { readonly minCents: number; readonly maxCents: number } | null;
}

export interface ListingPage {
  /** Le nombre de produits sous tous les filtres, toutes pages comprises. */
  readonly total: number;
  readonly products: readonly ProductCard[];
  readonly facets: ListingFacets;
}

/**
 * **La liste d'une catégorie ou d'une collection, filtrée, triée, comptée**
 * (`plan-catalogue.md`, § 6.3). Lue sur la projection que le catalogue tient
 * lui-même, en un nombre de requêtes fixe quel que soit le nombre de produits
 * (§ 8.2). « Disponible seulement » n'en est pas : le catalogue ne connaît
 * pas le stock.
 */
export abstract class ListingReader {
  /**
   * `null` : la catégorie n'est pas en service, ou la collection n'est pas
   * montrée maintenant (archivée, hors de sa fenêtre).
   *
   * @throws {InvalidListingPageError} une page hors des bornes.
   */
  abstract list(query: ListingQuery): Promise<ListingPage | null>;
}
