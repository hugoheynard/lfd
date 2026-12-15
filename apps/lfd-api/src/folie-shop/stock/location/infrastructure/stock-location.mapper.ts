import type {
  FolieShopStockBin as BinRow,
  FolieShopStockLocation as LocationRow,
} from "../../../../platform/database/client/client.js";
import { StockLocation, type StockLocationSnapshot } from "../domain/entities/stock-location.js";
import type { StockLocationView } from "../domain/ports/stock-location.reader.js";

export type LocationWithBins = LocationRow & { readonly bins: readonly BinRow[] };

/** Ligne → agrégat ; les codes d'adresse revalident. */
export function toDomain(row: LocationWithBins): StockLocation {
  return StockLocation.rehydrate(toSnapshot(row));
}

/** Ligne → vue de l'écran, adresses par code. */
export function toView(row: LocationWithBins): StockLocationView {
  const snapshot = toSnapshot(row);
  return { ...snapshot, bins: [...snapshot.bins].sort((a, b) => a.code.localeCompare(b.code)) };
}

function toSnapshot(row: LocationWithBins): StockLocationSnapshot {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    hostedInId: row.hostedInId,
    status: row.status,
    bins: row.bins.map((bin) => ({
      id: bin.id,
      code: bin.code,
      founding: bin.founding,
      status: bin.status,
    })),
  };
}
