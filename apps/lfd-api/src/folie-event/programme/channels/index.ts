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
export type { OpenSession, OpenSessionPayment, OpenSessionStatus } from "./open-sessions.js";
export { PublishedEvents } from "./published-events.js";
export type { PublishedEvent, PublishedEventStatus, PublishedVenue } from "./published-events.js";
export { OfferQuotas } from "./offer-quotas.js";
export type { EventOfferQuota } from "./offer-quotas.js";
export { EventTicketTypes } from "./event-ticket-types.js";
export type { EventTicketTypeIds, EventTicketTypePrice } from "./event-ticket-types.js";
export { EventNotices } from "./event-notices.js";
export type { EventNotice } from "./event-notices.js";
export { TransferRules } from "./transfer-rules.js";
export type { EventTransferRules } from "./transfer-rules.js";
export { ResaleRules } from "./resale-rules.js";
export type {
  ResaleOpening,
  ResalePrice,
  ResaleSettings,
} from "../event/domain/value-objects/resale-settings.js";
export {
  isResaleOffered,
  isResaleOver,
  RESALE_PRICES,
  resaleClosesAt,
} from "../event/domain/value-objects/resale-settings.js";
export { DoorSessions } from "./door-sessions.js";
export type { DoorSession, DoorSessionStatus } from "./door-sessions.js";
export { SeatingSessions } from "./seating-sessions.js";
export type { SeatingSession, SeatingTicketType } from "./seating-sessions.js";
export { SeatingSourceSessions } from "./seating-source-sessions.js";
export type { SeatingSourceSession } from "./seating-source-sessions.js";
export { EventSpaces } from "./event-spaces.js";
export type { EventSpace } from "./event-spaces.js";
export { WeekSessions } from "./week-sessions.js";
export type { WeekSession } from "./week-sessions.js";
export { VenueCompanies } from "./venue-companies.js";
export { TermsInForce } from "./terms-in-force.js";

/**
 * ## Le premier verrou de la vente
 *
 * L'événement pris en partage avant tout autre verrou (`plan-e5.md`, § 6.0).
 */
export { EventLocks } from "./event-locks.js";
export type { LockedEvent } from "./event-locks.js";

/**
 * ## Le prix d'une place
 *
 * Un seul calcul pour la page, la garde et la simulation (`plan-e4.md`,
 * § 5.1 et § 5.5) : des fonctions pures du programme, sans horloge ni base.
 */
export { priceSlices } from "../event/domain/entities/price-ladder.js";
export type { PriceLadder, PriceSlice } from "../event/domain/entities/price-ladder.js";
export { resolveVatRate } from "../event/domain/entities/vat-resolution.js";
export type { LatePaymentPolicy } from "../event/domain/entities/event-payment.js";
export { VatRate } from "../event/domain/value-objects/vat-rate.js";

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
export { TicketsOfRescheduledSession } from "./tickets-of-rescheduled-session.js";
export type { RescheduledSession } from "./tickets-of-rescheduled-session.js";
export { PaidEventCancellations } from "./paid-event-cancellations.js";
export type {
  PaidCancellationRequest,
  SeenCancellationPreview,
} from "./paid-event-cancellations.js";
