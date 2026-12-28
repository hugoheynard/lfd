import { discountedUnitPriceCents, type PromoDiscount } from "./promo-discount.js";
import { PromoCodeMakesFreeError } from "./promo-errors.js";

/**
 * **Un tarif qu'un code peut viser**, tel que le programme le décrit : le plus
 * bas prix qu'il peut afficher (prix de départ ou une marche) et son plancher.
 */
export interface PromoTarget {
  readonly id: string;
  readonly name: string;
  readonly lowestPriceCents: number;
  readonly floorCents: number | null;
}

/**
 * Un code ne rend jamais un billet payant gratuit (`plan-e4.md`, § 3 bis,
 * question 9) : pour faire moins, on offre le billet. Un tarif gratuit visé
 * (un tarif caché que le code ouvre) reste gratuit, ce n'est pas la remise qui
 * le fait.
 *
 * @throws {PromoCodeMakesFreeError} la remise mène un tarif payant visé à 0 €.
 */
export function assertNeverFree(discount: PromoDiscount, targets: readonly PromoTarget[]): void {
  const freed = targets.filter(
    ({ lowestPriceCents, floorCents }) =>
      lowestPriceCents > 0 && discountedUnitPriceCents(lowestPriceCents, floorCents, discount) <= 0,
  );
  if (freed.length > 0) {
    throw new PromoCodeMakesFreeError(freed.map(({ name }) => name));
  }
}
