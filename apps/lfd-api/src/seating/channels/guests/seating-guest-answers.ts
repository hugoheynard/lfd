import type { SeatingRef } from "../subjects/index.js";
import type { SeatingVisit } from "./seating-visit.js";

export interface GuestAnswer {
  readonly answer: "none" | "declared";
  readonly choices: readonly { readonly kind: "category" | "entry"; readonly key: string }[];
  readonly note: string;
  /** La version du texte d'accord qu'il a lu. */
  readonly consentVersion: string;
}

/** 🔴 **Ce qu'un convive dit de ses allergies**, une donnée de santé. */
export abstract class SeatingGuestAnswers {
  /**
   * Remplace la réponse précédente.
   *
   * @throws {OnlineAnswersClosedError} les réponses en ligne ne sont pas ouvertes.
   * @throws {OnlineChangesClosedError}
   * @throws {NoTableForBookingError}
   */
  abstract record(visit: SeatingVisit, guestRef: string, answer: GuestAnswer): Promise<void>;

  /** Jamais refusé : ni date limite, ni billet mort, ni sujet sans plan. Déjà effacée, rien ne s'écrit. */
  abstract erase(subject: SeatingRef, guestRef: string): Promise<void>;
}
