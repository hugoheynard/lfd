import type { StockPlace, StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import type { ReceiptCount } from "../entities/receipt-state.js";
import type { ValuedLine } from "../entities/valued-receipt.js";
import { QuarantineUnresolvedError } from "../errors/receipt-errors.js";
import { splitByLargestRemainder } from "./largest-remainder.js";
import type { Counted } from "./receipt-imputation.js";

/** La source des mouvements d'une réception : une valeur écrite au registre. */
export const RECEIPT_SOURCE_TYPE = "folie_shop_stock_receipt";

/** Où entrent les pièces : l'adresse de réception, et la quarantaine pour l'abîmé. */
export interface ReceiptPlaces {
  readonly receiving: StockPlace;
  /** `null` : rien n'est abîmé. */
  readonly quarantine: StockPlace | null;
}

/**
 * **Les mouvements d'une réception** (`plan-stock.md`, § 5.6, § 9.1) : par
 * ligne, un `receipt` pour le bon et un `receipt_damaged` pour l'abîmé, qui se
 * partagent la valeur de la ligne au prorata des pièces, au plus fort reste.
 * Le hors commande entre au coût moyen du moment.
 */
export function receiptPostingLines(
  lines: readonly ValuedLine[],
  offOrder: readonly ReceiptCount[],
  places: ReceiptPlaces,
): readonly StockPostingLine[] {
  return [
    ...lines.flatMap((line) => valuedEntries(line, places)),
    ...offOrder.flatMap((count) => averageEntries(count, places)),
  ];
}

function valuedEntries(line: ValuedLine, places: ReceiptPlaces): readonly StockPostingLine[] {
  const [good = 0n, damaged = 0n] = splitByLargestRemainder(
    line.goodsMillicents + line.landedMillicents,
    [BigInt(line.good), BigInt(line.damaged)],
  );
  const values = { receipt: good, receipt_damaged: damaged };
  return entries(line, places, (entry) => ({
    ...entry,
    kind: "entry",
    itemRef: line.sku,
    unit: "piece",
    valueMillicents: values[entry.reason],
  }));
}

function averageEntries(count: ReceiptCount, places: ReceiptPlaces): readonly StockPostingLine[] {
  return entries(count, places, (entry) => ({
    ...entry,
    kind: "entryAtAverage",
    itemRef: count.sku,
    unit: "piece",
  }));
}

interface ReceiptEntry {
  readonly reason: "receipt" | "receipt_damaged";
  readonly place: StockPlace;
  readonly quantity: number;
}

/** Une entrée pour le bon, une pour l'abîmé ; aucune pour zéro pièce. */
function entries(
  counted: Counted,
  places: ReceiptPlaces,
  lineOf: (entry: ReceiptEntry) => StockPostingLine,
): readonly StockPostingLine[] {
  const lines: StockPostingLine[] = [];
  if (counted.good > 0) {
    lines.push(lineOf({ reason: "receipt", place: places.receiving, quantity: counted.good }));
  }
  if (counted.damaged > 0) {
    if (places.quarantine === null) {
      throw new QuarantineUnresolvedError();
    }
    lines.push(
      lineOf({
        reason: "receipt_damaged",
        place: places.quarantine,
        quantity: counted.damaged,
      }),
    );
  }
  return lines;
}
