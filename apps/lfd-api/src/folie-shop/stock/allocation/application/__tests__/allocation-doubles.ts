import { StockOnHandReader, type StockOnHand } from "../../../channels/stock-on-hand.reader.js";
import type { InMemoryStockReservations } from "../../../reservation/application/__tests__/reservation-doubles.js";

/** Le disponible calculé sur les soldes doublés, comme la base le calcule sur les siens. */
export class AllocationsOnHand extends StockOnHandReader {
  constructor(private readonly reservations: InMemoryStockReservations) {
    super();
  }

  onHandOf(skus: readonly string[]): Promise<ReadonlyMap<string, readonly StockOnHand[]>> {
    const at = (sku: string) =>
      ["w", "o"].flatMap((locationId): readonly StockOnHand[] => {
        const row = this.reservations.allocations.get(`${locationId}|${sku}|NONE`);
        return row === undefined
          ? []
          : [
              {
                sku,
                locationId,
                locationName: locationId,
                locationKind: locationId === "w" ? "warehouse" : "online",
                onHand: row.onHand,
                reserved: row.reserved,
                available: row.onHand - row.reserved,
                computed: false,
              },
            ];
      });
    return Promise.resolve(new Map(skus.map((sku) => [sku, at(sku)])));
  }
}
