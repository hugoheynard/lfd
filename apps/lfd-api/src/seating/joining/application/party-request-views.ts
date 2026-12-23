import type { SeatingPartyRequestView } from "@lfd/backoffice-contracts";

import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import type { PartyRequest } from "../domain/entities/party-request.js";
import { companyOf, stillMatters } from "../domain/services/join-parties.js";

/** Les demandes qui attendent l'équipe, dans l'ordre reçu, sans celles qui n'ont plus d'objet. */
export function partyRequestViews(
  plan: SeatingPlan,
  pending: readonly PartyRequest[],
): readonly SeatingPartyRequestView[] {
  const names = new Map(plan.roster.bookings.map(({ ref, name }) => [ref, name]));
  return pending
    .filter((request) => stillMatters(plan, request))
    .map((request) => {
      const { id, bookingRef, targetBookingRef, requestedAt } = request.toPersistence();
      return {
        id,
        bookingRef,
        bookingName: names.get(bookingRef) ?? "",
        guestCount: plan.roster.guestsOf([bookingRef]).length,
        targetBookingRef,
        targetBookingName: names.get(targetBookingRef) ?? "",
        targetTableNumbers: tablesOf(plan, targetBookingRef),
        requestedAt: requestedAt.toISOString(),
      };
    });
}

function tablesOf(plan: SeatingPlan, bookingRef: string): readonly number[] {
  const guests = plan.roster.guestsOf(companyOf(plan, bookingRef));
  const taken = new Set(guests.map(({ ref }) => plan.seatOf(ref)?.tableId));
  return plan.tables.filter(({ id }) => taken.has(id)).map(({ number }) => number);
}
