import { searchBy } from "@lfd/contracts/text-search";

/**
 * **Retrouver une image par son étiquette**, par le moteur commun.
 *
 * Les approchées ne sortent que si RIEN ne répond exactement : le fil est
 * paginé dans l'ordre du fonds, il ne peut pas ranger les exactes devant.
 *
 * @returns les étiquettes qui répondent, telles qu'elles sont écrites.
 */
export function labelsMatching(labels: readonly string[], typed: string): readonly string[] {
  return searchBy(labels, typed, (label) => [label]);
}
