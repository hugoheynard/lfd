import { assertNoFreeSeat, type PromoUse } from "./promo-use.js";
import type { PricedSeats } from "./seat-hold.js";
import { InvalidSelectionError } from "./selection-errors.js";

/**
 * Des places qu'une sélection peut garder : au moins une par garde, et aucune
 * qu'un code déjà posé rendrait gratuite (`plan-e4.md`, § 13).
 *
 * @throws {InvalidSelectionError} une garde sans place.
 * @throws {PromoCodeMakesSelectionFreeError} le code posé rendrait une place payante gratuite.
 */
export function assertHoldableSeats(priced: readonly PricedSeats[], promo: PromoUse | null): void {
  if (priced.some(({ count }) => !Number.isInteger(count) || count < 1)) {
    throw new InvalidSelectionError("Une garde porte au moins une place.");
  }
  assertNoFreeSeat(priced, promo);
}
