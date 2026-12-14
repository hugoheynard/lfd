import { CollectionOrderNotAPermutationError } from "../errors/collection-errors.js";

/**
 * Les produits dans l'ordre de `wanted` — à condition qu'il en soit une
 * **permutation exacte** : chaque produit de la collection une fois, aucun de
 * plus. Pur : le refus dit ce qui manque et ce qui est en trop.
 *
 * @throws {CollectionOrderNotAPermutationError}
 */
export function collectionOrderOf(
  current: readonly string[],
  wanted: readonly string[],
): readonly string[] {
  const remaining = new Set(current);
  const unexpected: string[] = [];
  for (const id of wanted) {
    if (!remaining.delete(id)) {
      unexpected.push(id);
    }
  }
  if (remaining.size > 0 || unexpected.length > 0) {
    throw new CollectionOrderNotAPermutationError([...remaining], unexpected);
  }
  return [...wanted];
}
