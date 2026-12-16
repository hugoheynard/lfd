import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import { ShelfBook, type Shelf } from "../../../../shelf/domain/shelf-book.js";
import type { CountScope } from "../count-state.js";
import { StockCount } from "../stock-count.js";

export const AT = new Date(0);
export const later = (minutes: number): Date => new Date(minutes * 60_000);

export function countPlaces() {
  const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
  warehouse.addBin("w-a1", "A-1");
  return {
    warehouse,
    online: StockLocation.openOnline({ id: "o", name: "En ligne", host: warehouse }),
    transit: StockLocation.openTransit({ id: "t", name: "Transit", binId: "t-1" }),
  };
}

const CODES: Readonly<Record<string, string>> = { "w-gen": "GENERAL", "w-a1": "A-1" };

/** Les pièces de l'entrepôt sur ses étagères : `{ "w-gen": { TEE: 10 } }`. */
export function shelves(
  stock: Readonly<Record<string, Readonly<Record<string, number>>>>,
  corrections = 0,
): ShelfBook {
  return new ShelfBook(
    Object.entries(stock).flatMap(([binId, items]) =>
      Object.entries(items).map(([sku, onHand]): Shelf => ({
        binId,
        binCode: CODES[binId] ?? binId,
        founding: binId === "w-gen",
        sku,
        corrections,
        holdings: [{ locationId: "w", onHand, picked: 0 }],
      })),
    ),
  );
}

export function opened(book: ShelfBook, scope: CountScope = { kind: "all" }): StockCount {
  return StockCount.open({
    id: "c",
    reference: "INV-2000-0001",
    location: countPlaces().warehouse,
    hostName: null,
    scope,
    book,
    by: "ana",
    at: AT,
  });
}

export const place = (binId: string, sku: string) => ({
  ...{ binId, sku },
  binCode: CODES[binId] ?? binId,
});

export const by = (person: string, book: ShelfBook, at: Date = AT) => ({ book, by: person, at });

/** Terminer, en disant si l'écart est au-dessus du seuil. */
export const finishing = (book: ShelfBook, overThreshold = false, missingIsAbsent = false) => ({
  ...by("ana", book),
  missingIsAbsent,
  needsApproval: () => overThreshold,
});
