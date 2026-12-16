import type { ReceivedPriceGap } from "../../../channels/stock-revaluation.desk.js";
import type { RevaluationLine } from "../../../ledger/domain/stock-posting-line.js";
import { goodsInMillicents } from "../../../receipt/domain/services/receipt-valuation.js";
import type { EnteredLine, EnteredReceipt } from "../entered-receipt.js";
import { EnteredReceiptMissingError } from "../revaluation-errors.js";
import { revaluationLines, type ConcernedItem } from "./revaluation-lines.js";

interface EnteredGap extends ConcernedItem {
  readonly gap: ReceivedPriceGap;
  readonly line: EnteredLine;
}

/**
 * **Les écarts de prix d'une facture, en revalorisations** (`plan-stock.md`,
 * § 4.7) : chacun converti au taux figé de la réception où ses pièces sont
 * entrées, puis réuni par SKU, toutes réceptions confondues.
 *
 * @param receipts dans l'ordre des réceptions.
 * @throws {EnteredReceiptMissingError} une réception ou son article manque.
 */
export function priceGapLines(
  receipts: ReadonlyMap<string, EnteredReceipt>,
  gaps: readonly ReceivedPriceGap[],
): readonly RevaluationLine[] {
  const entered = enteredGaps(receipts, gaps);
  return revaluationLines(
    entered,
    entered.map(({ sku, gap, line }) => ({ sku, amount: amountOf(gap, line) })),
  );
}

/**
 * Chaque écart avec la ligne de réception qu'il vise, dans l'ordre des réceptions.
 *
 * @throws {EnteredReceiptMissingError} une réception ou son article manque.
 */
export function enteredGaps(
  receipts: ReadonlyMap<string, EnteredReceipt>,
  gaps: readonly ReceivedPriceGap[],
): readonly EnteredGap[] {
  const unknown = gaps.find((gap) => !receipts.has(gap.receiptId));
  if (unknown !== undefined) {
    throw new EnteredReceiptMissingError(`La réception ${unknown.receiptId}`);
  }
  return [...receipts.values()].flatMap((receipt) =>
    gaps
      .filter((gap) => gap.receiptId === receipt.id)
      .map((gap) => {
        const line = receipt.lines.find((candidate) => candidate.orderItemId === gap.orderItemId);
        if (line === undefined) {
          throw new EnteredReceiptMissingError(`L'article de commande ${gap.orderItemId}`);
        }
        return { receipt, sku: line.sku, gap, line };
      }),
  );
}

function amountOf(gap: ReceivedPriceGap, line: EnteredLine): bigint {
  // Arrondi une fois, sur la valeur absolue : une baisse et une hausse égales se compensent.
  const magnitude = goodsInMillicents({
    pieces: gap.pieces,
    unitPriceMinor: Math.abs(gap.unitGapMinor),
    currencyExponent: gap.currencyExponent,
    perEuroMicros: line.perEuroMicros,
  });
  return gap.unitGapMinor < 0 ? -magnitude : magnitude;
}
