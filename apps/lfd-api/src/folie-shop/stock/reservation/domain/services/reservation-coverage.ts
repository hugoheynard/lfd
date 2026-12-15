import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";
import { NO_LOT } from "../../../ledger/domain/stock-item-ref.js";
import type { StockPlace, StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import type { StockReservation } from "../entities/stock-reservation.js";
import { ReservationMismatchError } from "../errors/reservation-errors.js";

interface Tally {
  readonly locationId: string;
  readonly itemRef: string;
  reserved: number;
  leaving: number;
}

/** D'où une ligne fait sortir des pièces : une sortie, ou l'origine d'un déplacement. Une entrée ne sort rien. */
function leavingPlace(line: StockPostingLine): StockPlace | null {
  if (line.kind === "exit") {
    return line.place;
  }
  return line.kind === "move" ? line.from : null;
}

function keyOf(locationId: string, itemRef: string, lotRef: string): string {
  return `${locationId}\u0000${itemRef}\u0000${lotRef}`;
}

/**
 * **Les sorties disent exactement ce qui est réservé** (`plan-stock.md`,
 * § 5.4) : pour chaque emplacement, article et lot, les pièces qui sortent
 * — d'une ou de plusieurs adresses, choisies au prélèvement — égalent les
 * réservations consommées. Une sortie sans réservation, ou une réservation
 * consommée sans sortie, laisserait le réservé et le physique se décaler.
 *
 * @param nameOf le nom d'un emplacement, pour le message.
 * @throws {ReservationMismatchError} le premier écart, dans l'ordre des SKU.
 */
export function assertLinesCoverReservations(
  reservations: readonly StockReservation[],
  lines: readonly StockPostingLine[],
  nameOf: (locationId: string) => string,
): void {
  const tallies = new Map<string, Tally>();
  const tallyOf = (locationId: string, itemRef: string, lotRef: string): Tally => {
    const key = keyOf(locationId, itemRef, lotRef);
    const found = tallies.get(key);
    if (found !== undefined) {
      return found;
    }
    const created: Tally = { locationId, itemRef, reserved: 0, leaving: 0 };
    tallies.set(key, created);
    return created;
  };
  for (const reservation of reservations) {
    tallyOf(reservation.locationId, reservation.itemRef, reservation.lotRef).reserved +=
      reservation.quantity;
  }
  for (const line of lines) {
    const place = leavingPlace(line);
    if (place !== null) {
      tallyOf(place.locationId, line.itemRef, line.lotRef ?? NO_LOT).leaving += line.quantity;
    }
  }
  const gap = [...tallies.entries()]
    .sort(([a], [b]) => compareCodes(a, b))
    .map(([, tally]) => tally)
    .find((tally) => tally.reserved !== tally.leaving);
  if (gap !== undefined) {
    throw new ReservationMismatchError(
      gap.itemRef,
      nameOf(gap.locationId),
      gap.reserved,
      gap.leaving,
    );
  }
}
