import type { RevaluationLine } from "../../../ledger/domain/stock-posting-line.js";
import type { EnteredReceipt } from "../entered-receipt.js";
import { EnteredReceiptMissingError } from "../revaluation-errors.js";

/** La part d'un coût qui revient à un SKU, signée, en millicentimes. */
export interface ItemShare {
  readonly sku: string;
  readonly amount: bigint;
}

/** Un SKU qu'un coût vise, dans la réception où ses pièces sont entrées. */
export interface ConcernedItem {
  readonly receipt: EnteredReceipt;
  readonly sku: string;
}

/**
 * **Une seule revalorisation par SKU et par geste** (`plan-stock.md`, § 4.5) :
 * les pièces d'un SKU sont fongibles, la fraction encore en stock se mesure
 * donc sur toutes celles que les réceptions visées ont fait entrer. Ligne par
 * ligne, ou réception par réception, les mêmes pièces restantes compteraient
 * plusieurs fois et le stock prendrait trop. Une part nulle n'écrit rien.
 *
 * @param concerned dans l'ordre des réceptions : le mouvement se pose à
 *        l'entrepôt de la première qui a fait entrer le SKU.
 * @throws {EnteredReceiptMissingError} une part vise un SKU qu'aucune réception ne cite.
 */
export function revaluationLines(
  concerned: readonly ConcernedItem[],
  shares: readonly ItemShare[],
): readonly RevaluationLine[] {
  return [...amountsBySku(shares)].map(([sku, amountMillicents]) => {
    const receipts = [
      ...new Set(concerned.filter((item) => item.sku === sku).map((item) => item.receipt)),
    ];
    const [first] = receipts;
    if (first === undefined) {
      throw new EnteredReceiptMissingError(`L'article ${sku}`);
    }
    return {
      kind: "revaluation",
      reason: "revaluation",
      itemRef: sku,
      place: first.place,
      quantity: receipts
        .flatMap((receipt) => receipt.lines)
        .filter((line) => line.sku === sku)
        .reduce((sum, line) => sum + line.pieces, 0),
      amountMillicents,
    };
  });
}

/** Les parts réunies par SKU, sans celles qui s'annulent. */
export function amountsBySku(shares: readonly ItemShare[]): ReadonlyMap<string, bigint> {
  const amounts = new Map<string, bigint>();
  for (const { sku, amount } of shares) {
    amounts.set(sku, (amounts.get(sku) ?? 0n) + amount);
  }
  return new Map([...amounts].filter(([, amount]) => amount !== 0n));
}
