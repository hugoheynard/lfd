import type { RevaluationLine } from "../../../ledger/domain/stock-posting-line.js";
import type { EnteredReceipt } from "../entered-receipt.js";

/** La part d'un coût qui revient à un SKU d'une réception, signée, en millicentimes. */
export interface ItemShare {
  readonly sku: string;
  readonly amount: bigint;
}

/**
 * Une revalorisation **par SKU** de la réception (`plan-stock.md`, § 4.5) : les
 * pièces d'un SKU sont fongibles, la fraction encore en stock se mesure donc
 * sur toutes celles que la réception a fait entrer, pas ligne par ligne. Une
 * part nulle n'écrit rien.
 */
export function revaluationLines(
  receipt: EnteredReceipt,
  shares: readonly ItemShare[],
): readonly RevaluationLine[] {
  const amounts = new Map<string, bigint>();
  for (const { sku, amount } of shares) {
    amounts.set(sku, (amounts.get(sku) ?? 0n) + amount);
  }
  return [...amounts]
    .filter(([, amount]) => amount !== 0n)
    .map(([sku, amountMillicents]) => ({
      kind: "revaluation",
      reason: "revaluation",
      itemRef: sku,
      place: receipt.place,
      quantity: receipt.lines
        .filter((line) => line.sku === sku)
        .reduce((sum, line) => sum + line.pieces, 0),
      amountMillicents,
    }));
}
