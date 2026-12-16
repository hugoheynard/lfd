import type { PickedPieces } from "../../../channels/online-sale.desk.js";
import type { ExitReason } from "../../../ledger/domain/movement-reasons.js";
import type { ExitLine } from "../../../ledger/domain/stock-posting-line.js";
import type { ShelfBook } from "../../../shelf/domain/shelf-book.js";
import { salePosting } from "../../../shop-sales/domain/services/shop-sales-posting.js";

/** La raison d'une pièce vendue en ligne : une valeur écrite au registre. */
const ONLINE_SALE = "sale" satisfies ExitReason;

export function onlineExit({ sku, locationId, binId, quantity }: PickedPieces): ExitLine {
  return {
    ...{ kind: "exit", reason: ONLINE_SALE, itemRef: sku, quantity },
    place: { locationId, binId },
  };
}

/**
 * **De quelles adresses part une ligne** dont personne n'a dit où elle a été
 * prise : le même ordre qu'une vente de boutique (§ 8), `GENERAL` d'abord, et
 * jamais le carton d'un transfert tant qu'il reste autre chose.
 *
 * @param held ce que la ligne tient à cet emplacement.
 */
export function onlineSalePosting(
  locationId: string,
  held: readonly { readonly itemRef: string; readonly quantity: number }[],
  book: ShelfBook,
): readonly ExitLine[] {
  const pieces = new Map<string, number>();
  for (const { itemRef, quantity } of held) {
    pieces.set(itemRef, (pieces.get(itemRef) ?? 0) + quantity);
  }
  return salePosting(
    locationId,
    [...pieces].map(([sku, quantity]) => ({ sku, quantity, posted: quantity, missing: 0 })),
    book,
  ).map((line) => ({ ...line, reason: ONLINE_SALE }));
}
