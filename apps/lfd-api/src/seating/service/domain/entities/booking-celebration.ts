import type { SeatingRef } from "../../../channels/subjects/index.js";
import { InvalidCelebrationError } from "../errors/service-errors.js";

export const MAX_CELEBRATION_NOTE = 300;

export type CelebrationKind = "birthday" | "wedding" | "other";

export interface CelebrationDetails {
  readonly kind: CelebrationKind;
  readonly note: string;
  /** Qui est fêté ; `null` : non précisé. */
  readonly guestRef: string | null;
  /** À ne dire à personne de la tablée. */
  readonly surprise: boolean;
}

export interface CelebrationSnapshot extends CelebrationDetails {
  readonly subject: SeatingRef;
  readonly bookingRef: string;
}

/** La réservation qui fête, avec ses convives vivants. */
export interface CelebratingBooking {
  readonly ref: string;
  readonly guests: readonly { readonly ref: string }[];
}

/**
 * **Un anniversaire, un mariage, une occasion** — une par réservation
 * (`plan-de-table.md`, § 5). Elle appartient à la réservation, pas au fêté :
 * son billet mort, elle reste, sans personne.
 */
export class BookingCelebration {
  private constructor(private readonly state: CelebrationSnapshot) {}

  /** @throws {InvalidCelebrationError} */
  static record(
    subject: SeatingRef,
    booking: CelebratingBooking,
    { kind, note: written, guestRef, surprise }: CelebrationDetails,
  ): BookingCelebration {
    const note = written.trim();
    if (kind === "other" && note === "") {
      throw new InvalidCelebrationError("Dites en quelques mots ce qui est fêté.");
    }
    if (note.length > MAX_CELEBRATION_NOTE) {
      throw new InvalidCelebrationError(
        `La note tient en ${String(MAX_CELEBRATION_NOTE)} caractères au plus.`,
      );
    }
    if (guestRef !== null && !isGuestOf(booking, guestRef)) {
      throw new InvalidCelebrationError(
        "La personne fêtée n'est pas un convive à table de cette réservation : rechargez la page, puis choisissez-la de nouveau, ou laissez vide.",
      );
    }
    return new BookingCelebration({
      subject,
      bookingRef: booking.ref,
      kind,
      note,
      guestRef,
      surprise,
    });
  }

  static rehydrate(snapshot: CelebrationSnapshot): BookingCelebration {
    return new BookingCelebration(snapshot);
  }

  get bookingRef(): string {
    return this.state.bookingRef;
  }

  /** Le fêté, s'il est encore un convive de la réservation. */
  celebratedIn(booking: CelebratingBooking): string | null {
    const { guestRef } = this.state;
    return guestRef !== null && isGuestOf(booking, guestRef) ? guestRef : null;
  }

  repeats(other: BookingCelebration): boolean {
    const [mine, theirs] = [this.state, other.state];
    return (
      mine.bookingRef === theirs.bookingRef &&
      mine.kind === theirs.kind &&
      mine.note === theirs.note &&
      mine.guestRef === theirs.guestRef &&
      mine.surprise === theirs.surprise
    );
  }

  toPersistence(): CelebrationSnapshot {
    return this.state;
  }
}

function isGuestOf(booking: CelebratingBooking, guestRef: string): boolean {
  return booking.guests.some(({ ref }) => ref === guestRef);
}
