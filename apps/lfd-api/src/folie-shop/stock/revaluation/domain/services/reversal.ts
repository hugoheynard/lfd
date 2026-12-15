import type { RevaluationLine } from "../../../ledger/domain/stock-posting-line.js";
import { revaluationLines, type ConcernedItem } from "./revaluation-lines.js";

/** Ce qu'un geste a écrit pour un article : un mouvement ou un écart ; `null` : sans article. */
export interface WrittenCost {
  readonly itemRef: string | null;
  readonly amount: bigint;
}

export interface CostReversal {
  readonly lines: readonly RevaluationLine[];
  /** L'opposé de ce qui était allé en écart sans article. */
  readonly unallocatedMillicents: bigint;
}

/**
 * **L'opposé exact de ce qu'un geste a écrit** (`plan-stock.md`, § 4.5,
 * § 4.7) : par SKU, mouvements et écarts réunis, puis la même règle que le
 * geste pour ce qui en revient au stock d'aujourd'hui. L'original reste
 * écrit ; avec sa contre-passation, la somme fait zéro au millicentime.
 *
 * Le montant se lit, il ne se recalcule pas : un taux ou une répartition
 * rejoués pourraient tomber un millicentime à côté.
 */
export function reverseWritten(
  written: readonly WrittenCost[],
  concerned: readonly ConcernedItem[],
): CostReversal {
  return {
    lines: revaluationLines(
      concerned,
      written.flatMap(({ itemRef, amount }) =>
        itemRef === null ? [] : [{ sku: itemRef, amount: -amount }],
      ),
    ),
    unallocatedMillicents: -written
      .filter(({ itemRef }) => itemRef === null)
      .reduce((sum, { amount }) => sum + amount, 0n),
  };
}
