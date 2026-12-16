import type { StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import type { ShelfBook, ShelfHolding } from "../../../shelf/domain/shelf-book.js";
import type { CountGap } from "../entities/count-state.js";

/** La source des mouvements d'un inventaire au registre : une valeur écrite. */
export const COUNT_SOURCE_TYPE = "stock_count";

/**
 * **À qui va l'écart d'une étagère partagée** (`plan-stock.md`, § 5.3) : ce
 * qui manque se prend d'abord à l'entrepôt, puis à l'en-ligne qu'il héberge ;
 * ce qui est en trop va à l'entrepôt. Les pièces déjà dans un carton ne se
 * prennent à personne : elles ne sont pas sur l'étagère qu'on a comptée.
 *
 * @param ownerId l'emplacement inventorié, à qui sont les adresses.
 */
export function countAdjustments(
  ownerId: string,
  gaps: readonly CountGap[],
  book: ShelfBook,
): readonly StockPostingLine[] {
  return gaps.flatMap((gap): readonly StockPostingLine[] => {
    const { binId, sku: itemRef, delta } = gap;
    if (delta > 0) {
      const place = { locationId: ownerId, binId };
      const found = { itemRef, unit: "piece", quantity: delta, place } as const;
      return [{ kind: "entryAtAverage", reason: "count_adjust", ...found }];
    }
    return shortfall(ownerId, book.holdingsAt(binId, itemRef), -delta).map(
      ({ locationId, quantity }) => ({
        kind: "exit",
        reason: "count_adjust",
        itemRef,
        quantity,
        place: { locationId, binId },
      }),
    );
  });
}

function shortfall(
  ownerId: string,
  holdings: readonly ShelfHolding[],
  missing: number,
): readonly { readonly locationId: string; readonly quantity: number }[] {
  const ownerFirst = [
    ...holdings.filter((held) => held.locationId === ownerId),
    ...holdings.filter((held) => held.locationId !== ownerId),
  ];
  let left = missing;
  return ownerFirst.flatMap(({ locationId, onHand, picked }) => {
    const quantity = Math.min(Math.max(onHand - picked, 0), left);
    left -= quantity;
    return quantity === 0 ? [] : [{ locationId, quantity }];
  });
}
