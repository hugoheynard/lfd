import { searchTermsOf } from "@lfd/contracts/text-search";

/**
 * Les mots d'une saisie, repliés par le moteur commun : chacun devra se
 * trouver dans le nom ou le SKU. La requête est en SQL sur les ventes : sans
 * casse ni accents, mais sans tolérance de faute.
 */
export function productSearchWords(text: string): readonly string[] {
  return searchTermsOf(text);
}
