import type { ReceivedPriceGap } from "../../../channels/stock-revaluation.desk.js";
import type { RevaluationLine } from "../../../ledger/domain/stock-posting-line.js";
import { goodsInMillicents } from "../../../receipt/domain/services/receipt-valuation.js";
import type { EnteredReceipt } from "../entered-receipt.js";
import { EnteredReceiptMissingError } from "../revaluation-errors.js";
import { revaluationLines } from "./revaluation-lines.js";

/**
 * **Les écarts de prix d'une facture, en revalorisations** (`plan-stock.md`,
 * § 4.7) : chacun converti au taux figé de la réception où ses pièces sont
 * entrées, puis réuni par réception et par SKU.
 *
 * @throws {EnteredReceiptMissingError} une réception ou son article manque.
 */
export function priceGapLines(
  receipts: ReadonlyMap<string, EnteredReceipt>,
  gaps: readonly ReceivedPriceGap[],
): readonly RevaluationLine[] {
  const ids = [...new Set(gaps.map((gap) => gap.receiptId))];
  return ids.flatMap((id) => {
    const receipt = receipts.get(id);
    if (receipt === undefined) {
      throw new EnteredReceiptMissingError(`La réception ${id}`);
    }
    return revaluationLines(
      receipt,
      gaps.filter((gap) => gap.receiptId === id).map((gap) => shareOf(receipt, gap)),
    );
  });
}

function shareOf(receipt: EnteredReceipt, gap: ReceivedPriceGap) {
  const line = receipt.lines.find((candidate) => candidate.orderItemId === gap.orderItemId);
  if (line === undefined) {
    throw new EnteredReceiptMissingError(`L'article de commande ${gap.orderItemId}`);
  }
  // Arrondi une fois, sur la valeur absolue : une baisse et une hausse égales se compensent.
  const magnitude = goodsInMillicents({
    pieces: gap.pieces,
    unitPriceMinor: Math.abs(gap.unitGapMinor),
    currencyExponent: gap.currencyExponent,
    perEuroMicros: line.perEuroMicros,
  });
  return { sku: line.sku, amount: gap.unitGapMinor < 0 ? -magnitude : magnitude };
}
