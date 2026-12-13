import { SizeOrderNotAPermutationError } from "../errors/size-chart-errors.js";
import type { Size } from "../entities/size.js";
import { SizeCode } from "../value-objects/size-code.js";

/**
 * Les tailles dans l'ordre des `codes` — à condition qu'ils en soient une
 * **permutation exacte** : chaque taille une fois, aucune de plus.
 *
 * Pur, hors de l'agrégat : le refus dit ce qui manque et ce qui est en trop,
 * et ce calcul-là n'a pas besoin de l'état de la grille.
 *
 * @throws {SizeOrderNotAPermutationError}
 */
export function sizeOrderOf(sizes: readonly Size[], codes: readonly string[]): readonly Size[] {
  const remaining = new Map(sizes.map((size) => [size.code.key, size]));
  const ordered: Size[] = [];
  const unexpected: string[] = [];
  for (const raw of codes) {
    const key = SizeCode.keyOf(raw);
    const size = remaining.get(key);
    if (size === undefined) {
      unexpected.push(raw);
      continue;
    }
    remaining.delete(key);
    ordered.push(size);
  }
  const missing = [...remaining.values()].map((size) => size.code.value);
  if (missing.length > 0 || unexpected.length > 0) {
    throw new SizeOrderNotAPermutationError(missing, unexpected);
  }
  return ordered;
}
