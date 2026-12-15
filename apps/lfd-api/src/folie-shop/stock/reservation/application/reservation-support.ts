import { requireLocation } from "../../location/application/location-support.js";
import type { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import type { StockReservation } from "../domain/entities/stock-reservation.js";
import type {
  AllocationKey,
  StockReservationRepository,
} from "../domain/ports/stock-reservation.repository.js";

/**
 * Fait expirer les réservations échues d'une ligne de solde, chacune par sa
 * transition conditionnelle : celle qu'un autre geste a déjà terminée est
 * laissée. Rend le nombre de réservations expirées par CE geste.
 */
export async function expireDueAt(
  reservations: StockReservationRepository,
  key: AllocationKey,
  now: Date,
): Promise<number> {
  let expired = 0;
  for (const due of await reservations.dueAt(key, now)) {
    due.expire(now);
    if (await reservations.settle(due)) {
      expired += 1;
    }
  }
  return expired;
}

/** Le nom de chaque emplacement cité, ou 404 : les refus nomment le lieu, pas son id. */
export async function locationNames(
  locations: StockLocationRepository,
  ids: Iterable<string>,
): Promise<(locationId: string) => string> {
  const names = new Map<string, string>();
  for (const id of new Set(ids)) {
    names.set(id, (await requireLocation(locations, id)).name);
  }
  return (locationId) => names.get(locationId) ?? locationId;
}

/** L'ordre des verrous du stock : article, lot, emplacement, puis id. */
export function byReservationLockOrder(a: StockReservation, b: StockReservation): number {
  const left = [a.itemRef, a.lotRef, a.locationId, a.id];
  const right = [b.itemRef, b.lotRef, b.locationId, b.id];
  for (let index = 0; index < left.length; index += 1) {
    const order = compareCodes(left[index] ?? "", right[index] ?? "");
    if (order !== 0) {
      return order;
    }
  }
  return 0;
}
