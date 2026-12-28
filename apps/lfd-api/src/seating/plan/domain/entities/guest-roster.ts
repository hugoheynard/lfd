import type { SeatingBooking, SeatingGuest } from "../../../channels/subjects/index.js";
import { BookingNotSeatedHereError, GuestNotSeatedHereError } from "../errors/plan-errors.js";

export interface RosterGuest extends SeatingGuest {
  readonly bookingRef: string;
  /** Comment un refus le nomme. */
  readonly label: string;
}

export interface RosterBooking {
  readonly ref: string;
  readonly name: string;
  readonly guests: readonly RosterGuest[];
}

/**
 * **Qui est à asseoir maintenant** : les convives vivants dont la catégorie
 * s'assoit, et les réservations qui en gardent au moins un.
 */
export class GuestRoster {
  private readonly byBooking: ReadonlyMap<string, RosterBooking>;
  private readonly byGuest: ReadonlyMap<string, RosterGuest>;

  private constructor(readonly bookings: readonly RosterBooking[]) {
    this.byBooking = new Map(bookings.map((booking) => [booking.ref, booking]));
    this.byGuest = new Map(
      bookings.flatMap(({ guests }) => guests.map((guest) => [guest.ref, guest] as const)),
    );
  }

  static of(live: readonly SeatingBooking[], seatedCategoryIds: readonly string[]): GuestRoster {
    const seated = new Set(seatedCategoryIds);
    return new GuestRoster(
      live
        .map(({ ref, name, guests }) => ({
          ref,
          name,
          guests: guests
            .filter(({ categoryId }) => seated.has(categoryId))
            .map((guest) => ({
              ...guest,
              bookingRef: ref,
              label: guest.name ?? `un invité de ${name}`,
            })),
        }))
        .filter(({ guests }) => guests.length > 0),
    );
  }

  hasGuest(ref: string): boolean {
    return this.byGuest.has(ref);
  }

  hasBooking(ref: string): boolean {
    return this.byBooking.has(ref);
  }

  /** @throws {GuestNotSeatedHereError} */
  guest(ref: string): RosterGuest {
    const guest = this.byGuest.get(ref);
    if (guest === undefined) {
      throw new GuestNotSeatedHereError();
    }
    return guest;
  }

  /** @throws {BookingNotSeatedHereError} */
  guestsOf(bookingRefs: readonly string[]): readonly RosterGuest[] {
    return bookingRefs.flatMap((ref) => {
      const booking = this.byBooking.get(ref);
      if (booking === undefined) {
        throw new BookingNotSeatedHereError();
      }
      return booking.guests;
    });
  }
}
