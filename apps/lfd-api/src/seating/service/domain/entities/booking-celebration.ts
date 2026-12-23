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
  /**
   * Le numéro de personne du fêté : une autre à sa place n'est pas fêtée. `null` :
   * personne n'est désigné, ou la ligne a été écrite sans ce numéro.
   */
  readonly personRev: number | null;
}

export interface CelebratedGuest {
  readonly ref: string;
  readonly personRev: number;
}

/** La réservation qui fête, avec ses convives vivants. */
export interface CelebratingBooking {
  readonly ref: string;
  readonly guests: readonly CelebratedGuest[];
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
    const celebrated = booking.guests.find(({ ref }) => ref === guestRef);
    if (guestRef !== null && celebrated === undefined) {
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
      personRev: celebrated?.personRev ?? null,
      surprise,
    });
  }

  static rehydrate(snapshot: CelebrationSnapshot): BookingCelebration {
    return new BookingCelebration(snapshot);
  }

  get bookingRef(): string {
    return this.state.bookingRef;
  }

  /** Le fêté, s'il est encore un convive de la réservation, et la même personne. */
  celebratedIn(booking: CelebratingBooking): string | null {
    const { guestRef, personRev } = this.state;
    const guest = booking.guests.find(({ ref }) => ref === guestRef);
    return guest !== undefined && (personRev === null || guest.personRev === personRev)
      ? guest.ref
      : null;
  }

  /**
   * La même célébration, au sujet qui remplace le sien.
   *
   * @param booking la réservation, avec ses convives d'ici.
   * @param celebratedRef celui qui remplace le fêté ; `null` : personne.
   */
  carriedTo(
    subject: SeatingRef,
    booking: CelebratingBooking,
    celebratedRef: string | null,
  ): BookingCelebration {
    const moved = new BookingCelebration({ ...this.state, subject, guestRef: celebratedRef });
    const guestRef = moved.celebratedIn(booking);
    const guest = booking.guests.find(({ ref }) => ref === guestRef);
    return new BookingCelebration({
      ...moved.state,
      guestRef,
      personRev: guest?.personRev ?? null,
    });
  }

  repeats(other: BookingCelebration): boolean {
    const [mine, theirs] = [this.state, other.state];
    return (
      mine.bookingRef === theirs.bookingRef &&
      mine.kind === theirs.kind &&
      mine.note === theirs.note &&
      mine.guestRef === theirs.guestRef &&
      mine.personRev === theirs.personRev &&
      mine.surprise === theirs.surprise
    );
  }

  toPersistence(): CelebrationSnapshot {
    return this.state;
  }
}
