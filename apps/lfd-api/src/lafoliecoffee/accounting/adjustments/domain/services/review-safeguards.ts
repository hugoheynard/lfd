import { ReviewSafeguardsBothOffError } from "../errors/review-safeguard-errors.js";

/**
 * **Le réglage « Validation à quatre yeux »** (`le-pointage-et-les-rattrapages.md`).
 * Allumé, un rattrapage d'argent est proposé et attend une autre personne ;
 * éteint, son auteur l'applique.
 */
export interface AdjustmentFourEyes {
  readonly enabled: boolean;
}

/**
 * La validation à quatre yeux est-elle allumée ? Ligne absente : oui — c'est
 * l'état d'avant le réglage, et rien ne retire un contrôle en silence.
 */
export function fourEyesIsOn(setting: AdjustmentFourEyes | null): boolean {
  return setting?.enabled ?? true;
}

/** Les deux réglages qui font relire une correction, tels qu'ils seraient après le geste. */
export interface ReviewSafeguards {
  readonly fourEyes: boolean;
  readonly pointageHolds: boolean;
}

/**
 * **Les deux ne s'éteignent jamais ensemble** : éteinte, la validation à
 * quatre yeux laisse le pointage seul relire une correction avant la facture
 * (décidé par Hugo le 2026-12-14). Refuse l'état d'arrivée s'il éteint tout.
 *
 * @throws {ReviewSafeguardsBothOffError} les deux seraient éteints.
 */
export function ensureSomeReview(
  after: ReviewSafeguards,
  turnedOff: "four_eyes" | "pointage_hold",
): void {
  if (!after.fourEyes && !after.pointageHolds) {
    throw new ReviewSafeguardsBothOffError(turnedOff);
  }
}
