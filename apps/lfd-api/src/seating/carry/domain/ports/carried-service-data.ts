import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { BookingCelebration } from "../../../service/domain/entities/booking-celebration.js";
import type { GuestAllergies } from "../../../service/domain/entities/guest-allergies.js";

export interface CarriedData {
  readonly answers: readonly GuestAllergies[];
  readonly celebrations: readonly BookingCelebration[];
}

/**
 * Les données de santé et les célébrations d'un sujet reporté, au moment où son
 * plan se reprend : elles s'écrivent ici, et l'ancien sujet n'en garde AUCUNE.
 */
export abstract class CarriedServiceData {
  abstract move(from: SeatingRef, data: CarriedData, ticket: WriteTicket): Promise<void>;
}
