import { searchBy } from '@lfd/contracts/text-search';

/**
 * **La recherche de client des rattrapages**, la même dans chaque onglet : par
 * l'un des noms (enseigne, raison sociale, libellé). Vide : tout répond.
 */
export function searchClients<T>(
  rows: readonly T[],
  query: string,
  namesOf: (row: T) => readonly (string | null)[],
): readonly T[] {
  return searchBy(rows, query, namesOf);
}
