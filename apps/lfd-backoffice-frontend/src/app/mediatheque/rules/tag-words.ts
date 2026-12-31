import { searchBy } from '@lfd/contracts/text-search';

/**
 * **Les mots-clés, tels qu'on les écrit et qu'on les cherche** — purs, pour
 * que la bande et les panneaux disent la même chose.
 */

/** La même normalisation que le domaine : découpé, en minuscules. */
export function normalizeTag(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Combien de suggestions au plus : au-delà, on tape une lettre de plus. */
export const SUGGESTION_LIMIT = 8;

/**
 * Les mots existants qui répondent à la saisie, hors ceux déjà portés.
 *
 * N'importe où dans le mot, comme la bande : « sant » trouve « croissant ».
 */
export function tagSuggestions(
  vocabulary: readonly string[],
  needle: string,
  worn: readonly string[],
): readonly string[] {
  if (needle.trim() === '') {
    return [];
  }
  const kept = new Set(worn);
  const free = vocabulary.filter((word) => !kept.has(word));
  return searchBy(free, needle, (word) => [word]).slice(0, SUGGESTION_LIMIT);
}

/**
 * Le vocabulaire filtré par une recherche, les mots les plus portés d'abord
 * (puis l'ordre alphabétique).
 *
 * N'importe où dans le mot : « sant » doit trouver « croissant », sinon il
 * faut savoir comment le tag commence pour le retrouver, ce qui est
 * exactement ce qu'on ne sait pas. Et sans égard aux accents : « eclair »
 * trouve « éclair », parce qu'on tape vite.
 */
export function rankedTags<T extends { readonly tag: string; readonly count: number }>(
  all: readonly T[],
  search: string,
): readonly T[] {
  const ranked = [...all].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'fr'));
  return searchBy(ranked, search, (entry) => [entry.tag]);
}
