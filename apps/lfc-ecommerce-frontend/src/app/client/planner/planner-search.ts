/** Le moins de caractères avant de chercher : en deçà, tout correspondrait. */
export const SEARCH_MIN_LENGTH = 2;
/** Le plus de résultats proposés : une liste qui se lit d'un coup d'œil. */
export const SEARCH_MAX_RESULTS = 8;

/** Un texte sans accents ni casse, pour comparer ce qu'on tape à ce qu'on vend. */
function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/**
 * **Les produits qui répondent à une recherche** — par leur nom ou leur SKU,
 * sans accents ni casse ; rien sous {@link SEARCH_MIN_LENGTH} caractères, au
 * plus {@link SEARCH_MAX_RESULTS}, dans l'ordre du catalogue.
 */
export function searchProducts<T extends { readonly sku: string; readonly name: string }>(
  items: readonly T[],
  query: string,
): readonly T[] {
  const wanted = folded(query.trim());
  if (wanted.length < SEARCH_MIN_LENGTH) {
    return [];
  }
  return items
    .filter((item) => folded(item.name).includes(wanted) || folded(item.sku).includes(wanted))
    .slice(0, SEARCH_MAX_RESULTS);
}
