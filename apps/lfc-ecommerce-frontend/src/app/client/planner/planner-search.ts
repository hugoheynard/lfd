import { searchProducts as searchCatalogue } from '@lfd/b2b-ui/search';

/** Le moins de caractères avant de chercher : en deçà, tout correspondrait. */
export const SEARCH_MIN_LENGTH = 2;
/** Le plus de résultats proposés : une liste qui se lit d'un coup d'œil. */
export const SEARCH_MAX_RESULTS = 8;

/**
 * **Les produits qui répondent à une recherche** — par leur nom ou leur SKU,
 * par le moteur commun ; rien sous {@link SEARCH_MIN_LENGTH} caractères, au
 * plus {@link SEARCH_MAX_RESULTS}, les plus proches d'abord.
 */
export function searchProducts<T extends { readonly sku: string; readonly name: string }>(
  items: readonly T[],
  query: string,
): readonly T[] {
  if (query.trim().length < SEARCH_MIN_LENGTH) {
    return [];
  }
  return searchCatalogue(items, query, {
    nameOf: (item) => item.name,
    skuOf: (item) => item.sku,
  }).slice(0, SEARCH_MAX_RESULTS);
}
