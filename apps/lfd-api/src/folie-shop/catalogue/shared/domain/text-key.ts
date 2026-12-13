/**
 * La **clé de comparaison** d'un libellé saisi : sans accents, en minuscules,
 * espaces resserrés. « Écru » et « ecru », « Épaule » et « epaule »,
 * « Bleu  nuit » et « bleu nuit » désignent la même chose pour qui les choisit
 * dans une liste ; c'est la règle de tout doublon refusé dans le catalogue.
 */
export function textKey(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLocaleLowerCase("fr")
    .replace(/\s+/gu, " ")
    .trim();
}
