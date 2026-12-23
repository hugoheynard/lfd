import type { SeatingBooking } from "../../../channels/subjects/index.js";

/** Ce qu'un sujet garde, sans ce que disent les réponses : l'effacement n'a pas à les lire. */
export interface HeldData {
  readonly answers: readonly { readonly guestRef: string; readonly personRev: number }[];
  /** Les réservations qui ont une célébration. */
  readonly bookingRefs: readonly string[];
}

/**
 * Ce qui ne vaut plus : la réponse d'un convive mort ou d'une personne que
 * quelqu'un a remplacée, et la célébration d'une réservation morte.
 *
 * Un convive vivant dont le tarif ne s'assoit plus garde la sienne : un réglage
 * du plan se corrige, une donnée effacée non.
 */
export function obsoleteData(held: HeldData, live: readonly SeatingBooking[]): HeldData {
  const persons = new Map(
    live.flatMap(({ guests }) => guests.map(({ ref, personRev }) => [ref, personRev] as const)),
  );
  const bookings = new Set(live.map(({ ref }) => ref));
  return {
    answers: held.answers.filter(({ guestRef, personRev }) => persons.get(guestRef) !== personRev),
    bookingRefs: held.bookingRefs.filter((ref) => !bookings.has(ref)),
  };
}

/**
 * Le même, sans ce qui attend la reprise du plan : un convive ou une réservation
 * dont le remplaçant vit ailleurs, tant que CE sujet-là n'est pas à son échéance.
 */
export function withoutAwaited(
  obsolete: HeldData,
  awaitedGuests: ReadonlySet<string>,
  awaitedBookings: ReadonlySet<string>,
): HeldData {
  return {
    answers: obsolete.answers.filter(({ guestRef }) => !awaitedGuests.has(guestRef)),
    bookingRefs: obsolete.bookingRefs.filter((ref) => !awaitedBookings.has(ref)),
  };
}

export function sizeOf({ answers, bookingRefs }: HeldData): number {
  return answers.length + bookingRefs.length;
}
