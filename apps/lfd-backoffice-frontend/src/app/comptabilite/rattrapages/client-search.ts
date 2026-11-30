/** Sans casse ni accent : « cafe » trouve « Café ». */
export function searchable(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/**
 * **La recherche de client des rattrapages**, la même dans chaque onglet :
 * l'un des noms (enseigne, raison sociale, libellé) contient la recherche.
 * Vide : tout répond.
 */
export function matchesClient(query: string, names: readonly (string | null)[]): boolean {
  const needle = searchable(query);
  return needle === '' || names.some((name) => searchable(name ?? '').includes(needle));
}
