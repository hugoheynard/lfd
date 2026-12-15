import type { LateApproachCost } from "../../../channels/stock-revaluation.desk.js";
import type { RevaluationLine } from "../../../ledger/domain/stock-posting-line.js";
import { splitApproachCost } from "../../../receipt/domain/services/receipt-valuation.js";
import type { EnteredReceipt } from "../entered-receipt.js";
import { revaluationLines, type ConcernedItem } from "./revaluation-lines.js";

export interface LateCostSplit {
  readonly lines: readonly RevaluationLine[];
  /** Le conteneur n'a fait entrer que du hors commande : personne ne porte le frais. */
  readonly unallocatedMillicents: bigint;
}

/**
 * **Un frais tardif, réparti comme à la réception** (`plan-stock.md`, § 4.5) :
 * la même clé, sur les mêmes lignes et la même valeur des marchandises. La
 * somme des parts et du non-réparti redonne exactement le frais.
 */
export function splitLateCost(
  receipt: EnteredReceipt,
  cost: Pick<LateApproachCost, "amountCents" | "allocation">,
): LateCostSplit {
  const { shares, unallocatedMillicents } = splitApproachCost(
    cost,
    receipt.lines.map((line) => line.goodsMillicents),
    receipt.lines.map((line) => BigInt(line.pieces)),
  );
  return {
    lines: revaluationLines(
      concernedItems(receipt),
      receipt.lines.map((line, index) => ({ sku: line.sku, amount: shares[index] ?? 0n })),
    ),
    unallocatedMillicents,
  };
}

/** Un frais d'approche vise tout ce que le conteneur a fait entrer. */
export function concernedItems(receipt: EnteredReceipt): readonly ConcernedItem[] {
  return receipt.lines.map(({ sku }) => ({ receipt, sku }));
}
