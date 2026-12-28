import { discountedUnitPriceCents, type PromoDiscount } from "../../promo/domain/promo-discount.js";
import type { PromoUseTerms } from "../../promo/domain/promo-code.js";
import {
  PromoAlreadyAppliedError,
  PromoCodeMakesSelectionFreeError,
} from "../../promo/domain/promo-errors.js";
import {
  isLive,
  isResale,
  type PricedSeats,
  type SeatHold,
  type SeatHoldState,
} from "./seat-hold.js";
import type { SelectionSnapshot } from "./selection-snapshot.js";

/** Les états d'une utilisation : ceux d'une garde, qu'elle suit. Des valeurs écrites. */
export type PromoUseState = SeatHoldState;

/**
 * **L'utilisation d'un code par une sélection** (`plan-e4.md`, § 5.6). Elle
 * se prend comme une place (`promo_code.used`) et suit les gardes de sa
 * sélection : en cours de paiement avec elles, convertie avec elles, rendue
 * avec elles. La remise et les tarifs visés y sont recopiés au moment où le
 * code est posé : l'équipe qui change le code ensuite ne touche pas la
 * sélection.
 */
export interface PromoUse {
  readonly id: string;
  readonly promoCodeId: string;
  readonly code: string;
  readonly discount: PromoDiscount;
  readonly ticketTypeIds: readonly string[];
  readonly state: PromoUseState;
  readonly takenAt: Date;
  /** Posée si et seulement si l'utilisation est rendue. */
  readonly releasedAt: Date | null;
}

/**
 * Pose un code sur une sélection. Reposé, le même code ne change rien ; un
 * autre code est refusé : une sélection n'en porte qu'un.
 *
 * @returns l'utilisation neuve ; `null` : ce code y est déjà.
 * @throws {PromoAlreadyAppliedError} un autre code y est déjà.
 * @throws {PromoCodeMakesSelectionFreeError} il rendrait gratuite une place payante gardée.
 */
export function promoUseOf(
  { promo: current, holds }: SelectionSnapshot,
  terms: PromoUseTerms,
  id: string,
  at: Date,
): PromoUse | null {
  if (current !== null) {
    if (current.promoCodeId === terms.promoCodeId) {
      return null;
    }
    throw new PromoAlreadyAppliedError(current.code);
  }
  const use: PromoUse = { id, ...terms, state: "held", takenAt: at, releasedAt: null };
  assertNoFreeSeat(holds.filter(isLive), use);
  return use;
}

/**
 * Un code ne rend jamais une place payante gratuite (`plan-e4.md`, § 13) :
 * sa déclaration le refuse sur les prix du moment, et ceci le tient quand un
 * tarif a baissé depuis — à la pose du code, et à chaque place gardée ensuite.
 *
 * @throws {PromoCodeMakesSelectionFreeError} une place payante tomberait à 0 €.
 */
export function assertNoFreeSeat(seats: readonly PricedSeats[], use: PromoUse | null): void {
  if (seats.some((seat) => seat.unitPriceCents > 0 && paidUnitPriceCents(seat, use) <= 0)) {
    throw new PromoCodeMakesSelectionFreeError();
  }
}

/** L'utilisation suit ses gardes : `from → to`, rendue à `releasedAt`. Sinon, inchangée. */
export function movePromoUse(
  use: PromoUse | null,
  from: PromoUseState,
  to: PromoUseState,
  releasedAt: Date | null,
): PromoUse | null {
  return use?.state === from ? { ...use, state: to, releasedAt } : use;
}

/** Les tarifs cachés que l'utilisation ouvre à la sélection, tant qu'elle tient. */
export function openedTicketTypeIds(use: PromoUse | null): ReadonlySet<string> {
  return use === null || use.state === "released" ? new Set() : new Set(use.ticketTypeIds);
}

/**
 * **Le prix payé d'une place** de cette garde : son prix figé, moins la remise
 * de l'utilisation si elle vise son tarif — arrondie au centime inférieur,
 * jamais sous le plancher figé de la garde (`discountedUnitPriceCents`). Une
 * utilisation rendue ne remet rien : sa sélection ne paie plus.
 */
export function paidUnitPriceCents(
  hold: Pick<SeatHold, "ticketTypeId" | "unitPriceCents" | "floorCents" | "resaleListingId">,
  use: PromoUse | null,
): number {
  // Une remise sur une revente serait prise au vendeur (`plan-e6.md`, § 6.3).
  if (isResale(hold)) {
    return hold.unitPriceCents;
  }
  if (use === null || use.state === "released" || !use.ticketTypeIds.includes(hold.ticketTypeId)) {
    return hold.unitPriceCents;
  }
  return discountedUnitPriceCents(hold.unitPriceCents, hold.floorCents, use.discount);
}

/** Le total des gardes qui tiennent encore des places, remise comprise, en centimes TTC. */
export function totalCentsOf(holds: readonly SeatHold[], use: PromoUse | null): number {
  return holds
    .filter(isLive)
    .reduce((sum, hold) => sum + hold.count * paidUnitPriceCents(hold, use), 0);
}

/**
 * Les gardes à leur prix payé — ce que les billets impriment. L'utilisation
 * est lue telle qu'elle était au paiement : rendue par l'abandon du paiement
 * puis reprise par un paiement tardif, le client a payé ce prix.
 */
export function holdsAtPaidPrice(holds: readonly SeatHold[], use: PromoUse | null): SeatHold[] {
  const paid = use === null ? null : { ...use, state: "converted" as const, releasedAt: null };
  return holds.map((hold) => ({ ...hold, unitPriceCents: paidUnitPriceCents(hold, paid) }));
}
