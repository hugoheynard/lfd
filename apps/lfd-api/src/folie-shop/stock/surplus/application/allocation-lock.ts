import type {
  ReservedBalance,
  ReservedStock,
  StockReservationKey,
} from "../../reservation/domain/ports/reserved-stock.js";
import type { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";

/** Des lignes de solde verrouillées, leurs réservations échues rendues. */
export interface SettledBalances {
  readonly balances: readonly ReservedBalance[];
  /** Les réservations vivantes que ce geste tient : les seules qu'il peut relâcher. */
  readonly reservationIds: ReadonlySet<string>;
}

/**
 * Verrouille des lignes de solde, fait expirer leurs réservations échues, et
 * rend ce qui reste promis. À appeler après le verrou de la valeur de ces
 * articles : c'est l'ordre de toute écriture au stock.
 */
export async function lockSettledBalances(
  reserved: ReservedStock,
  reservations: StockReservationRepository,
  keys: readonly StockReservationKey[],
  now: Date,
): Promise<SettledBalances> {
  const balances: ReservedBalance[] = [];
  const reservationIds = new Set<string>();
  for (const { reservations: live, ...balance } of await reserved.lock(keys)) {
    let expired = 0;
    for (const reservation of live) {
      if (reservation.isDue(now)) {
        reservation.expire(now);
        await reservations.settle(reservation);
        expired += reservation.quantity;
      } else {
        reservationIds.add(reservation.id);
      }
    }
    balances.push({ ...balance, reserved: balance.reserved - expired });
  }
  return { balances, reservationIds };
}
