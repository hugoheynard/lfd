import type { SeatingPlan } from "../../../plan/domain/entities/seating-plan.js";
import type { PartyRequest, PartyRequestOutcome } from "../entities/party-request.js";

/** `together` : déjà réunies, ou la même ; `waits` : l'équipe décide. */
export type JoinOutcome = "together" | "merged" | "waits";

/**
 * Ce que fait un code entré par un ami (`plan-de-table.md`, § 10). Les deux
 * tablées fusionnent si aucune n'est placée ni verrouillée ; un seul convive
 * assis, ou un verrou, et personne ne bouge.
 *
 * @param freshId l'identifiant de la tablée, si aucune des deux n'en a.
 */
export function joinParties(
  plan: SeatingPlan,
  bookingRef: string,
  targetRef: string,
  freshId: string,
): JoinOutcome {
  if (areTogether(plan, bookingRef, targetRef)) {
    return "together";
  }
  if (isSettled(plan, bookingRef) || isSettled(plan, targetRef)) {
    return "waits";
  }
  plan.formParty([targetRef, bookingRef], freshId);
  return "merged";
}

export function areTogether(plan: SeatingPlan, a: string, b: string): boolean {
  return a === b || (plan.partyOf(a)?.bookingRefs.includes(b) ?? false);
}

/** Combien ils sont en tout ; `null` : la réservation n'est réunie à personne. */
export function partySizeOf(plan: SeatingPlan, bookingRef: string): number | null {
  const party = plan.partyOf(bookingRef);
  return party === null ? null : plan.roster.guestsOf(party.bookingRefs).length;
}

/** Les réservations qui viennent avec elle, elle comprise. */
export function companyOf(plan: SeatingPlan, bookingRef: string): readonly string[] {
  return plan.partyOf(bookingRef)?.bookingRefs ?? [bookingRef];
}

/** Une demande a un objet tant que ses deux réservations vivent, séparées. */
export function stillMatters(plan: SeatingPlan, request: PartyRequest): boolean {
  const { bookingRef, targetBookingRef } = request.toPersistence();
  return (
    plan.roster.hasBooking(bookingRef) &&
    plan.roster.hasBooking(targetBookingRef) &&
    !areTogether(plan, bookingRef, targetBookingRef)
  );
}

/** Ce que le client lit de sa dernière demande ; acceptée puis défaite, elle n'en est plus une. */
export function requestStateOf(
  plan: SeatingPlan,
  latest: PartyRequest | null,
): Exclude<PartyRequestOutcome, "accepted"> | "none" {
  if (latest === null || !stillMatters(plan, latest)) {
    return "none";
  }
  const { outcome } = latest.toPersistence();
  return outcome === "accepted" ? "none" : outcome;
}

function isSettled(plan: SeatingPlan, bookingRef: string): boolean {
  return (
    plan.partyOf(bookingRef)?.locked === true ||
    plan.roster.guestsOf(companyOf(plan, bookingRef)).some(({ ref }) => plan.seatOf(ref) !== null)
  );
}
