import type { RevaluationLine } from "../../../ledger/domain/stock-posting-line.js";
import {
  amountsBySku,
  revaluationLines,
  type ConcernedItem,
  type ItemShare,
} from "./revaluation-lines.js";

/** Ce qu'un geste a écrit pour un article : un mouvement ou un écart ; `null` : sans article. */
export interface WrittenCost {
  /** Au stock (un mouvement), ou en écart de coût. */
  readonly inStock: boolean;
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
 * § 4.7) : par SKU, mouvements et écarts réunis. Le stock d'aujourd'hui en
 * prend sa part par la même règle que le geste, mais **jamais plus que le
 * mouvement d'origine n'y avait mis ou pris** : des pièces arrivées depuis
 * n'ont rien reçu de ce coût. Le reste va en écart. L'original reste écrit ;
 * avec sa contre-passation, la somme fait zéro au millicentime.
 *
 * Le montant se lit, il ne se recalcule pas : un taux ou une répartition
 * rejoués pourraient tomber un millicentime à côté.
 */
export function reverseWritten(
  written: readonly WrittenCost[],
  concerned: readonly ConcernedItem[],
): CostReversal {
  const inStock = amountsBySku(sharesOf(written.filter((one) => one.inStock)));
  return {
    lines: revaluationLines(
      concerned,
      sharesOf(written).map(({ sku, amount }) => ({ sku, amount: -amount })),
    ).map((line) => ({
      ...line,
      stockLimitMillicents: magnitudeOf(inStock.get(line.itemRef) ?? 0n),
    })),
    unallocatedMillicents: -written
      .filter(({ itemRef }) => itemRef === null)
      .reduce((sum, { amount }) => sum + amount, 0n),
  };
}

function sharesOf(written: readonly WrittenCost[]): readonly ItemShare[] {
  return written.flatMap(({ itemRef, amount }) =>
    itemRef === null ? [] : [{ sku: itemRef, amount }],
  );
}

function magnitudeOf(amount: bigint): bigint {
  return amount < 0n ? -amount : amount;
}
