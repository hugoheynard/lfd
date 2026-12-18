import type { DoorScope, DoorTicket } from "../door-roster.js";

/**
 * **Chercher un billet à la porte, en ligne** (`plan-e3.md`, § 7.2) : par le
 * code dicté (exact), ou par une partie du nom, sans tenir compte de la casse.
 */
export abstract class DoorTicketSearch {
  abstract search(scope: DoorScope, text: string, limit: number): Promise<readonly DoorTicket[]>;
}
