import { BusinessError, TechnicalError } from "../../../../../platform/shared/errors/app-error.js";

/** Le réglage qu'on tentait d'éteindre. */
export type ReviewSafeguard = "four_eyes" | "pointage_hold";

const BOTH_OFF_MESSAGES: Readonly<Record<ReviewSafeguard, string>> = {
  four_eyes:
    "Le pointage ne retient pas la facture : sans validation à deux, une correction partirait en facture sans qu'une autre personne l'ait vue. Allumez d'abord le pointage.",
  pointage_hold:
    "La validation à quatre yeux est éteinte : sans le pointage, une correction partirait en facture sans qu'une autre personne l'ait vue. Allumez d'abord la validation à quatre yeux.",
};

/**
 * Éteindre ce réglage laisserait les deux éteints : une correction d'argent
 * appliquée par son auteur partirait en facture sans second regard
 * (`le-pointage-et-les-rattrapages.md`, décidé par Hugo le 2026-12-14).
 */
export class ReviewSafeguardsBothOffError extends BusinessError {
  constructor(turnedOff: ReviewSafeguard) {
    super("accounting.settings.review_safeguards_both_off", BOTH_OFF_MESSAGES[turnedOff]);
  }
}

/** Le verrou des réglages pris hors d'une unité de travail : il serait relâché aussitôt. */
export class SettingsLockOutsideTransactionError extends TechnicalError {
  constructor() {
    super(
      "accounting.settings.lock_outside_transaction",
      "Le verrou des réglages de la comptabilité a été demandé hors d'une unité de travail : il serait relâché aussitôt pris. Rien n'a été réglé ; signalez-le à l'équipe technique.",
    );
  }
}
