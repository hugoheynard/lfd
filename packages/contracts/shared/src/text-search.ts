/**
 * **Le moteur de la recherche tolérante** : sans casse, sans accents, à une ou
 * deux fautes de frappe près. Pur, sans framework ni dépendance.
 *
 * Le SEUL endroit où cette tolérance s'écrit (demandé par Hugo le 2026-12-31) :
 * les écrans et l'API l'importent par `@lfd/contracts/text-search`. Il vit ici
 * parce que tous les consommateurs dépendent déjà de ce paquet, et sous son
 * propre chemin pour ne pas embarquer le baril (`zod`) au démarrage d'un front.
 *
 * Il compare des mots. Classer, paginer ou choisir les champs lus appartient à
 * chaque recherche : `searchProducts` pour les produits, `labelsMatching` pour
 * les images.
 */

/** En dessous, aucune faute n'est tolérée ; à partir de, une ; puis deux. */
const ONE_TYPO_FROM = 4;
const TWO_TYPOS_FROM = 8;

/** Minuscules, sans accents, toute ponctuation devenue une espace. */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Les mots d'un texte, normalisés ; vide pour une ponctuation seule. */
export function searchWordsOf(text: string): readonly string[] {
  const normalized = normalizeSearchText(text);
  return normalized === "" ? [] : normalized.split(" ");
}

/** Combien de fautes un mot tapé de cette longueur peut porter. */
export function typoBudget(length: number): number {
  if (length >= TWO_TYPOS_FROM) {
    return 2;
  }
  return length >= ONE_TYPO_FROM ? 1 : 0;
}

/**
 * Distance de Damerau-Levenshtein (variante « alignement optimal ») : lettre
 * manquante, en trop, remplacée, ou deux voisines inversées comptent une faute.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = best;
    }
  }
  return d[a.length]![b.length]!;
}

/**
 * Le mot tapé est-il, à `budget` fautes près, le mot entier ou son début ?
 * On compare aussi aux débuts de longueur voisine (± le budget) : « crosi »
 * est le début de « croissant » à une inversion près, « croisant » ce mot à
 * une lettre manquante près, et « crossant » le début « croiss » d'une lettre.
 */
function nearlyMatches(typed: string, word: string, budget: number): boolean {
  if (damerauLevenshtein(typed, word) <= budget) {
    return true;
  }
  const shortest = Math.max(1, typed.length - budget);
  const longest = Math.min(word.length - 1, typed.length + budget);
  for (let length = shortest; length <= longest; length++) {
    if (damerauLevenshtein(typed, word.slice(0, length)) <= budget) {
      return true;
    }
  }
  return false;
}

/** Un mot tapé est-il dans ces mots tel quel, à une ou deux fautes près, ou pas du tout ? */
export type WordMatch = "exact" | "approximate" | "none";

/** Compare un mot tapé, déjà normalisé, aux mots d'un texte (`searchWordsOf`). */
export function matchWord(typed: string, words: readonly string[]): WordMatch {
  if (words.some((word) => word.includes(typed))) {
    return "exact";
  }
  const budget = typoBudget(typed.length);
  if (budget > 0 && words.some((word) => nearlyMatches(typed, word, budget))) {
    return "approximate";
  }
  return "none";
}
