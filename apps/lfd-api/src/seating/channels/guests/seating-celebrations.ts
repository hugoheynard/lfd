import type { GuestCelebration } from "./seating-table.reader.js";
import type { SeatingVisit } from "./seating-visit.js";

/** **Ce que fête une réservation.** */
export abstract class SeatingCelebrations {
  /**
   * Remplace ce qui était noté.
   *
   * @throws {InvalidCelebrationError}
   * @throws {NoTableForBookingError}
   * @throws {OnlineChangesClosedError}
   */
  abstract record(
    visit: SeatingVisit,
    bookingRef: string,
    celebration: GuestCelebration,
  ): Promise<void>;

  /**
   * @throws {NoTableForBookingError}
   * @throws {OnlineChangesClosedError}
   */
  abstract erase(visit: SeatingVisit, bookingRef: string): Promise<void>;
}
