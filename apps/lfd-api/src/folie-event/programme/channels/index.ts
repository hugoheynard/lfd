/**
 * La porte du programme (`programme/`) pour le reste du bloc : la billetterie
 * n'y entre que par ici (`pnpm gate folie-event-subcontexts`).
 */

/**
 * ## Ce que le programme sait répondre
 *
 * Les lectures qu'il déclare et tient sur ses propres tables
 * (`documentation/folie-event/plan-e2.md`, § 5).
 */
export { OpenSessions } from "./open-sessions.js";
export type { OpenSession, OpenSessionStatus } from "./open-sessions.js";
export { PublishedEvents } from "./published-events.js";
export type { PublishedEvent, PublishedEventStatus, PublishedVenue } from "./published-events.js";
export { OfferQuotas } from "./offer-quotas.js";
export type { EventOfferQuota } from "./offer-quotas.js";
export { DoorSessions } from "./door-sessions.js";
export type { DoorSession, DoorSessionStatus } from "./door-sessions.js";

/**
 * ## Le mur entre sociétés
 *
 * Les sociétés qu'une personne gère (`plan-e1.md`, § 6) : la billetterie pose
 * le même mur sur ses routes de l'équipe.
 */
export { CompanyWalls } from "./company-walls.js";
export type { CompanyWall } from "./company-walls.js";

/**
 * ## Ce que le programme demande à la billetterie
 *
 * Déclaré ici, tenu par la billetterie (`plan-e2.md`, § 7).
 */
export { TicketsOfCancelledEvent } from "./tickets-of-cancelled-event.js";
export type { CancelledEvent } from "./tickets-of-cancelled-event.js";
