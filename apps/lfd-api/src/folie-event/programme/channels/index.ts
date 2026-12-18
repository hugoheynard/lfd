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
