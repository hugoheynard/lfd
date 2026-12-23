/**
 * ## Ce que le plan de table fait pour un client
 *
 * DÉCLARÉ et TENU par le bloc — la figure de `allergens/channels/choices/`. Une
 * application y passe une fois son client reconnu ; ses routes publiques restent
 * chez elle (`documentation/folie-event/plan-de-table.md`, § 9).
 */
export type { SeatingVisit } from "./seating-visit.js";
export { SeatingInvitations, type PartyJoined } from "./seating-invitations.js";
export {
  SeatingTableReader,
  type BookingTable,
  type GuestAllergyOptions,
  type GuestCelebration,
  type GuestTable,
  type OnlineWindow,
} from "./seating-table.reader.js";
export { SeatingGuestAnswers, type GuestAnswer } from "./seating-guest-answers.js";
export { SeatingCelebrations } from "./seating-celebrations.js";
export { GuestSeatsReader, type GuestSeat } from "./guest-seats.reader.js";
