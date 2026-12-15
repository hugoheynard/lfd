import type { FolieShopStockReservation } from "../../../../platform/database/client/client.js";
import { StockReservation } from "../domain/entities/stock-reservation.js";

/** Ligne ↔ agrégat : l'agrégat se rehydrate tel qu'il a été écrit. */
export function toDomain(row: FolieShopStockReservation): StockReservation {
  return StockReservation.rehydrate({
    id: row.id,
    holder: { type: row.holderType, id: row.holderId },
    locationId: row.locationId,
    itemRef: row.itemRef,
    lotRef: row.lotRef,
    quantity: row.quantity,
    expiresAt: row.expiresAt,
    state: row.state,
    placedAt: row.placedAt,
    endedAt: row.endedAt,
  });
}
