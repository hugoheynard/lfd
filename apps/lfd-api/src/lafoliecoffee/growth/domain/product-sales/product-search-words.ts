const ACCENTS = /\p{Diacritic}/gu;

/** Les mots d'une saisie, sans casse ni accent : chacun devra se trouver dans le nom ou le SKU. */
export function productSearchWords(text: string): readonly string[] {
  return text
    .normalize("NFD")
    .replace(ACCENTS, "")
    .toLowerCase()
    .split(/\s+/u)
    .filter((word) => word !== "");
}
