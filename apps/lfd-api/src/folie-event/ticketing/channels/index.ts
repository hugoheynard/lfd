/**
 * La porte de la billetterie (`ticketing/`) pour le reste du bloc : le
 * programme n'y entre que par ici (`pnpm gate folie-event-subcontexts`).
 */

/**
 * ## Ce que la billetterie sait répondre
 *
 * Les lectures qu'elle déclare et tient sur ses propres tables.
 */
export { TakenSeats } from "./taken-seats.js";
export type { SeatsTaken } from "./taken-seats.js";
export { SoldTickets } from "./sold-tickets.js";
export { ResaleTicketsOnSale } from "./resale-tickets.js";
export type { ResaleTickets, ResaleTypeOnSale } from "./resale-tickets.js";

/**
 * ## Ce qu'une route du programme qui fait signer des billets doit porter
 *
 * Annuler ou reporter une soirée réécrit à ses inscrits : sans clé, 503.
 */
export { TicketingKeysMissingInterceptor } from "../keys/http/keys-missing.interceptor.js";
