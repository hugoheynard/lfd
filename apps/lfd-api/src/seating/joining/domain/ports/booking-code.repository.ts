import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { BookingCode } from "../entities/booking-code.js";

/** Les codes d'un sujet : le sujet est dans chaque requête, un code d'ailleurs est inconnu. */
export abstract class BookingCodeRepository {
  /** `null` : jamais demandé. */
  abstract load(subject: SeatingRef, bookingRef: string): Promise<BookingCode | null>;

  abstract byCode(subject: SeatingRef, code: string): Promise<BookingCode | null>;

  abstract allOf(subject: SeatingRef): Promise<readonly BookingCode[]>;

  /** Un code ne se réécrit pas : l'ajout échoue si la réservation en a un, ou si un autre l'a. */
  abstract add(codes: readonly BookingCode[], ticket: WriteTicket): Promise<void>;
}
