import { isShortCode } from "../../../../platform/id/short-code.js";
import type { SeatingRef } from "../../../channels/subjects/index.js";
import { InvalidPartyCodeError } from "../errors/joining-errors.js";

/**
 * **Le code d'une réservation, à partager entre amis** (`plan-de-table.md`, § 4).
 * Il est à la réservation, pas à la tablée : fusionner ou détacher garde valides
 * tous les codes déjà envoyés. Il ne change jamais.
 */
export class BookingCode {
  private constructor(
    readonly subject: SeatingRef,
    readonly bookingRef: string,
    readonly code: string,
  ) {}

  /** @throws {InvalidPartyCodeError} */
  static of(subject: SeatingRef, bookingRef: string, code: string): BookingCode {
    if (!isShortCode(code)) {
      throw new InvalidPartyCodeError();
    }
    return new BookingCode(subject, bookingRef, code);
  }

  /** Le même code, au sujet qui remplace le sien. */
  carriedTo(subject: SeatingRef): BookingCode {
    return new BookingCode(subject, this.bookingRef, this.code);
  }
}
