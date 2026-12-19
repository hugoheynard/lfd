import type { SeatClaim } from "../seat-claim.js";

/**
 * Par tarif, le rang déjà atteint par l'échelle de prix :
 * `GREATEST(high_water, sold)`, lu sur la ligne que la prise vient de
 * verrouiller (`plan-e4.md`, § 5.5). La i-ième place prise a le rang `rang + i`.
 */
export type RanksReached = ReadonlyMap<string, number>;

/**
 * **La jauge, pour garder des places à un prix** (`plan-e4.md`, § 5.2) : la
 * même prise que {@link SeatStock.take} — même écriture conditionnelle, même
 * ordre de verrous —, qui rend en plus le rang de chaque tarif. Un port à part :
 * l'inscription et l'offre ne lisent pas de prix.
 */
export abstract class RankedSeatStock {
  /**
   * @throws {SessionFullError} la séance n'a plus assez de places.
   * @throws {TicketTypeSoldOutError} un tarif a atteint son quota.
   */
  abstract take(claim: SeatClaim): Promise<RanksReached>;
}
