import type { SeatingBooking, SeatingRef } from "../../channels/subjects/index.js";
import type { BookingCelebration } from "../../service/domain/entities/booking-celebration.js";
import type { GuestAllergies } from "../../service/domain/entities/guest-allergies.js";

/** Le sujet reporté, et ses remplaçants. */
export interface RescheduledSubject {
  readonly subject: SeatingRef;
  readonly live: readonly SeatingBooking[];
  readonly replacements: ReadonlyMap<string, string>;
}

/** 🔴 Une réponse ne suit que la MÊME personne : un billet réattribué depuis le report repart sans. */
export function carriedAnswers(
  answers: readonly GuestAllergies[],
  { subject, live, replacements }: RescheduledSubject,
): readonly GuestAllergies[] {
  const guests = new Map(live.flatMap((booking) => booking.guests.map((one) => [one.ref, one])));
  return answers.flatMap((answer) => {
    const guest = guests.get(replacements.get(answer.guestRef) ?? "");
    return guest === undefined ? [] : (answer.carriedTo(subject, guest) ?? []);
  });
}

/** Une célébration suit sa réservation ; le fêté, seulement s'il est la même personne. */
export function carriedCelebrations(
  celebrations: readonly BookingCelebration[],
  { subject, live, replacements }: RescheduledSubject,
): readonly BookingCelebration[] {
  const bookings = new Map(live.map((booking) => [booking.ref, booking]));
  return celebrations.flatMap((celebration) => {
    const booking = bookings.get(celebration.bookingRef);
    const { guestRef } = celebration.toPersistence();
    return booking === undefined
      ? []
      : [celebration.carriedTo(subject, booking, replacements.get(guestRef ?? "") ?? null)];
  });
}
