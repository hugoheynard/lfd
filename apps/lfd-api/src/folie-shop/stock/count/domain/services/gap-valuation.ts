import type { StockValue } from "../../../ledger/domain/entities/stock-value.js";
import type { CountGap } from "../entities/count-state.js";

/** Un écart et ce qu'il vaut au coût moyen du moment, signé comme lui. */
export interface ValuedGap extends CountGap {
  readonly valueMillicents: bigint;
  /** L'article n'a jamais eu de coût : sa valeur est zéro faute de mieux. */
  readonly unvalued: boolean;
}

export function valuedGaps(
  gaps: readonly CountGap[],
  values: ReadonlyMap<string, StockValue>,
): readonly ValuedGap[] {
  return gaps.map((gap) => {
    const entry = values.get(gap.sku)?.averageOf(Math.abs(gap.delta));
    const value = entry?.value ?? 0n;
    return {
      ...gap,
      valueMillicents: gap.delta < 0 ? -value : value,
      unvalued: entry?.unvalued ?? true,
    };
  });
}

/** Ce que pèsent des écarts : la somme des valeurs absolues, un plus ne compense pas un moins. */
export function absoluteValue(gaps: readonly { readonly valueMillicents: bigint }[]): bigint {
  return gaps.reduce(
    (sum, { valueMillicents }) => sum + (valueMillicents < 0n ? -valueMillicents : valueMillicents),
    0n,
  );
}

/**
 * Vrai si un écart porte sur un article qui n'a jamais eu de coût : son zéro
 * veut dire « inconnu », et ne prouve pas qu'il est sous le seuil. Une autre
 * personne le regarde.
 */
export function hasUnvalued(gaps: readonly { readonly unvalued: boolean }[]): boolean {
  return gaps.some(({ unvalued }) => unvalued);
}
