/**
 * **Le moteur de recherche de produits**, pur et sans framework : une liste déjà
 * chargée en entier, une requête tapée, et la liste filtrée puis triée.
 *
 * Décidé avec Hugo le 2026-11-24 : une seule recherche de produits, tolérante
 * aux fautes de frappe, côté front. Chaque écran dit seulement où lire le nom,
 * le SKU et, s'il le veut, des textes de plus (la famille) ; le moteur ne
 * connaît aucun type d'article.
 */

import { matchWord, normalizeSearchText, searchWordsOf } from '@lfd/contracts/text-search';

export { damerauLevenshtein, normalizeSearchText, typoBudget } from '@lfd/contracts/text-search';

/** Où lire, sur un article, ce que la recherche compare. */
export interface ProductSearchKeys<T> {
  readonly nameOf: (item: T) => string;
  /** Le SKU — ou plusieurs, quand un produit porte ceux de ses déclinaisons. */
  readonly skuOf: (item: T) => string | readonly string[];
  /** Des textes de plus dont les mots comptent comme ceux du nom (la famille…). */
  readonly extraOf?: ((item: T) => string | readonly string[]) | undefined;
}

/** Le rang d'un article retenu : plus petit, plus haut dans la liste. */
const RANK_SKU_EXACT = 0;
const RANK_NAME_STARTS = 1;
const RANK_ALL_WORDS_EXACT = 2;
const RANK_APPROXIMATE = 3;

function extraWords<T>(item: T, keys: ProductSearchKeys<T>): readonly string[] {
  if (keys.extraOf === undefined) {
    return [];
  }
  const extra = keys.extraOf(item);
  const texts: readonly string[] = typeof extra === 'string' ? [extra] : extra;
  return texts.flatMap(searchWordsOf);
}

/** Le rang de l'article pour cette requête, ou `null` s'il ne répond pas. */
function rankOf<T>(
  item: T,
  rawQuery: string,
  typedWords: readonly string[],
  keys: ProductSearchKeys<T>,
): number | null {
  const skuOrSkus = keys.skuOf(item);
  const skus = (typeof skuOrSkus === 'string' ? [skuOrSkus] : skuOrSkus).map((sku) =>
    sku.toLowerCase(),
  );
  if (skus.includes(rawQuery)) {
    return RANK_SKU_EXACT;
  }
  const name = normalizeSearchText(keys.nameOf(item));
  const query = typedWords.join(' ');
  if (query !== '' && name.startsWith(query)) {
    return RANK_NAME_STARTS;
  }
  const skuMatches = skus.some((sku) => sku.includes(rawQuery));
  if (typedWords.length === 0) {
    return skuMatches ? RANK_ALL_WORDS_EXACT : null;
  }
  const words = [...(name === '' ? [] : name.split(' ')), ...extraWords(item, keys)];
  let approximate = false;
  for (const typed of typedWords) {
    const match = matchWord(typed, words);
    if (match === 'none') {
      return skuMatches ? RANK_ALL_WORDS_EXACT : null;
    }
    approximate ||= match === 'approximate';
  }
  return approximate && !skuMatches ? RANK_APPROXIMATE : RANK_ALL_WORDS_EXACT;
}

/**
 * Les articles qui répondent à la requête, les exacts d'abord (SKU exact, puis
 * nom qui commence par la requête, puis tous les mots trouvés tels quels), les
 * approchés ensuite ; à rang égal, l'ordre reçu. Le SKU se cherche tel quel,
 * en sous-chaîne, jamais approché : un SKU voisin est un autre article.
 * Une requête vide rend la liste telle quelle.
 */
export function searchProducts<T>(
  items: readonly T[],
  query: string,
  keys: ProductSearchKeys<T>,
): readonly T[] {
  const rawQuery = query.trim().toLowerCase();
  if (rawQuery === '') {
    return items;
  }
  const typedWords = searchWordsOf(query);
  const ranked: { readonly item: T; readonly rank: number; readonly index: number }[] = [];
  items.forEach((item, index) => {
    const rank = rankOf(item, rawQuery, typedWords, keys);
    if (rank !== null) {
      ranked.push({ item, rank, index });
    }
  });
  return ranked.sort((a, b) => a.rank - b.rank || a.index - b.index).map((entry) => entry.item);
}
