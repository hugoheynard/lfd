import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { BookingCelebration } from "../entities/booking-celebration.js";
import type { GuestAllergies } from "../entities/guest-allergies.js";

/**
 * Ce que la fiche de service lit. Deux lectures : les célébrations se lisent
 * sans jamais demander les allergies à la base.
 */
export abstract class ServiceDataReader {
  /** 🔴 Seulement pour qui a `seating_allergies`. Réponses périmées comprises : l'appelant les écarte. */
  abstract allergiesOf(subject: SeatingRef): Promise<readonly GuestAllergies[]>;

  abstract celebrationsOf(subject: SeatingRef): Promise<readonly BookingCelebration[]>;
}
