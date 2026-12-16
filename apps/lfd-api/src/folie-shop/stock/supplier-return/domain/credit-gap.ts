import { splitByLargestRemainder } from "../../receipt/domain/services/largest-remainder.js";

/** Une ligne d'un retour, telle qu'elle est sortie. */
export interface ShippedLine {
  readonly sku: string;
  readonly pieces: number;
  /** La valeur sortie, positive. */
  readonly valueMillicents: bigint;
}

/** L'écart de coût d'une ligne, au signe de `CostVariance`. */
export interface LineGap {
  readonly sku: string;
  readonly amountMillicents: bigint;
}

/**
 * **Ce que l'avoir ne rend pas, ligne par ligne** (`plan-stock.md`, § 4.8) :
 * valeur sortie moins avoir, au prorata de la valeur sortie, au plus fort
 * reste. Des pièces sorties sans valeur se répartissent au nombre de pièces.
 * La somme des écarts redonne exactement la différence ; un écart nul ne
 * s'écrit pas.
 */
export function creditGaps(
  lines: readonly ShippedLine[],
  creditMillicents: bigint,
): readonly LineGap[] {
  const values = lines.map((line) => line.valueMillicents);
  const shipped = values.reduce((sum, value) => sum + value, 0n);
  const weights = shipped > 0n ? values : lines.map((line) => BigInt(line.pieces));
  const gap = shipped - creditMillicents;
  const sign = gap < 0n ? -1n : 1n;
  const shares = splitByLargestRemainder(gap * sign, weights);
  return lines
    .map(({ sku }, index) => ({ sku, amountMillicents: (shares[index] ?? 0n) * sign }))
    .filter(({ amountMillicents }) => amountMillicents !== 0n);
}
