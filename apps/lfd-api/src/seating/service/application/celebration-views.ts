import type { SeatingCelebrationView } from "@lfd/backoffice-contracts";

import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import type { BookingCelebration } from "../domain/entities/booking-celebration.js";

/** Ce que fêtent les réservations à table, dans leur ordre ; une réservation morte n'y est plus. */
export function celebrationViews(
  plan: SeatingPlan,
  celebrations: readonly BookingCelebration[],
): readonly SeatingCelebrationView[] {
  const byBooking = new Map(celebrations.map((one) => [one.bookingRef, one]));
  return plan.roster.bookings.flatMap((booking) => {
    const celebration = byBooking.get(booking.ref);
    if (celebration === undefined) {
      return [];
    }
    const { kind, note, surprise } = celebration.toPersistence();
    const guestRef = celebration.celebratedIn(booking);
    return [
      {
        bookingRef: booking.ref,
        bookingName: booking.name,
        kind,
        note,
        guestRef,
        guestName: booking.guests.find(({ ref }) => ref === guestRef)?.name ?? null,
        surprise,
      },
    ];
  });
}
