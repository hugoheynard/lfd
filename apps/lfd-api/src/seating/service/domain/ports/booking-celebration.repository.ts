import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { BookingCelebration } from "../entities/booking-celebration.js";

/** Le port d'écriture des célébrations, dans la transaction du geste. */
export abstract class BookingCelebrationRepository {
  abstract load(subject: SeatingRef, bookingRef: string): Promise<BookingCelebration | null>;

  abstract save(celebration: BookingCelebration, ticket: WriteTicket): Promise<void>;

  /** Un effacement PHYSIQUE : la note est un texte libre sur une personne. */
  abstract erase(celebration: BookingCelebration, ticket: WriteTicket): Promise<void>;
}
