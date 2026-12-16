import { takeFromBins } from "../../../availability/domain/services/take-from-bins.js";
import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";
import type { ExitLine } from "../../../ledger/domain/stock-posting-line.js";
import type { ShelfBook } from "../../../shelf/domain/shelf-book.js";
import type { SoldPieces } from "./sold-pieces.js";

/** La source des mouvements d'un lot de ventes au registre : une valeur écrite. */
export const SHOP_SALES_SOURCE_TYPE = "shop_sales";

interface SaleBin {
  readonly binId: string;
  readonly binCode: string;
  readonly quantity: number;
}

/**
 * **D'où sortent les pièces vendues** (`plan-stock.md`, § 8) : d'abord
 * `GENERAL`, puis les adresses par code. La caisse ne dit pas d'où on les a
 * prises ; les pièces d'un carton préparé ne servent donc qu'en dernier, le
 * client n'a pas acheté dans le carton.
 *
 * @param lines par article du stock : un kit virtuel y est déjà ses composants.
 */
export function salePosting(
  shopId: string,
  lines: readonly SoldPieces[],
  book: ShelfBook,
): readonly ExitLine[] {
  return lines.flatMap(({ sku, posted }) => {
    const shelves = book.shelves
      .filter((shelf) => shelf.sku === sku)
      .sort(
        (a, b) => Number(b.founding) - Number(a.founding) || compareCodes(a.binCode, b.binCode),
      );
    const free: SaleBin[] = shelves.map(({ binId, binCode }) => ({
      ...{ binId, binCode },
      quantity: book.freeAt(binId, sku, shopId),
    }));
    const packed: SaleBin[] = shelves.map(({ binId, binCode, holdings }, index) => ({
      ...{ binId, binCode },
      quantity:
        holdings
          .filter((held) => held.locationId === shopId)
          .reduce((sum, held) => sum + held.onHand, 0) - (free[index]?.quantity ?? 0),
    }));
    const byBin = new Map<string, number>();
    for (const { binId, quantity } of takeFromBins([...free, ...packed], posted)) {
      byBin.set(binId, (byBin.get(binId) ?? 0) + quantity);
    }
    return [...byBin].map(([binId, quantity]) => ({
      kind: "exit" as const,
      reason: "shop_sales" as const,
      itemRef: sku,
      quantity,
      place: { locationId: shopId, binId },
    }));
  });
}
