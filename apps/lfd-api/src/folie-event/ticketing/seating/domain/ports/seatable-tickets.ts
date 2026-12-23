import type { SeatableTicket } from "../session-bookings.js";

/**
 * Les billets d'une séance qui ont droit à une chaise : ni annulés, ni
 * remboursés, ni reportés. À lire une fois le mur passé.
 */
export abstract class SeatableTickets {
  /** Entiers, dans un ordre stable. */
  abstract of(sessionId: string): Promise<readonly SeatableTicket[]>;

  /** Les tarifs dont la séance a encore un billet vivant. */
  abstract ticketTypesOf(sessionId: string): Promise<ReadonlySet<string>>;
}
