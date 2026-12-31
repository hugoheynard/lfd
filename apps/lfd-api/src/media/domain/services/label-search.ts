import { matchWord, searchWordsOf } from "@lfd/contracts/text-search";

/**
 * **Retrouver une image par son étiquette**, comme on la tape : sans casse, sans
 * accents, à une ou deux fautes près (le moteur commun, `text-search`).
 *
 * Les approchées ne sortent que si RIEN ne répond exactement : le fil est
 * paginé dans l'ordre du fonds, il ne peut pas ranger les exactes devant.
 *
 * @returns les étiquettes qui répondent, telles qu'elles sont écrites.
 */
export function labelsMatching(labels: readonly string[], typed: string): readonly string[] {
  const words = searchWordsOf(typed);
  if (words.length === 0) {
    // Que de la ponctuation : rien à normaliser, on la cherche telle quelle.
    return labels.filter((label) => label.includes(typed.trim()));
  }
  const exact: string[] = [];
  const approximate: string[] = [];
  for (const label of labels) {
    const labelWords = searchWordsOf(label);
    const matches = words.map((word) => {
      const match = matchWord(word, labelWords);
      // Un numéro ne s'approche pas : `IMG_2031` et `IMG_2032` sont deux photos.
      return match === "approximate" && /\p{N}/u.test(word) ? "none" : match;
    });
    if (matches.every((match) => match === "exact")) {
      exact.push(label);
    } else if (!matches.includes("none")) {
      approximate.push(label);
    }
  }
  return exact.length > 0 ? exact : approximate;
}
