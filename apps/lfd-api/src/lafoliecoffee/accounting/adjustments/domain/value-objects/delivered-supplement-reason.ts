import {
  ADJUSTMENT_REASON_TEXT_MAX,
  DELIVERED_SUPPLEMENT_REASON_CODES,
  DELIVERED_SUPPLEMENT_REASON_LABELS,
  type DeliveredSupplementReasonCode,
} from "@lfd/contracts";

import { AdjustmentReasonInvalidError } from "../errors/adjustment-errors.js";

/** Le séparateur du libellé et du texte saisi, comme le motif des autres rattrapages. */
const SEPARATOR = " — ";

/** Le seul motif qui ne dit rien par lui-même : il demande un texte. */
const OTHER: DeliveredSupplementReasonCode = "other";

/**
 * **Le motif d'un complément constaté après coup** (`plan-pointage-avant-facture.md`, § 35) —
 * un code de la liste du geste, que le taux de commandes sans rattrapage
 * détaille, et un texte libre, obligatoire pour « Autre ». Le motif en toutes
 * lettres (« Article en plus non saisi — deux croissants ajoutés au sac ») est
 * ce que lisent la trace, le lien du complément et la cloche.
 */
export class DeliveredSupplementReason {
  private constructor(
    readonly code: DeliveredSupplementReasonCode,
    readonly text: string,
  ) {}

  /** @throws {AdjustmentReasonInvalidError} hors liste, « Autre » sans texte, ou un texte trop long. */
  static of(rawCode: string, rawText: string): DeliveredSupplementReason {
    const code = DELIVERED_SUPPLEMENT_REASON_CODES.find((known) => known === rawCode);
    if (code === undefined) {
      throw new AdjustmentReasonInvalidError(
        `Le motif « ${rawCode} » n'est pas un motif de complément : choisissez « article en plus non saisi » ou « autre ».`,
      );
    }
    const text = rawText.trim();
    if (code === OTHER && text === "") {
      throw new AdjustmentReasonInvalidError(
        "Le motif « Autre » demande une explication : dites en quelques mots pourquoi l'article en plus n'a pas été saisi.",
      );
    }
    if (text.length > ADJUSTMENT_REASON_TEXT_MAX) {
      throw new AdjustmentReasonInvalidError(
        `L'explication dépasse ${String(ADJUSTMENT_REASON_TEXT_MAX)} caractères : raccourcissez-la.`,
      );
    }
    return new DeliveredSupplementReason(code, text);
  }

  /** « Libellé — texte », ou le libellé seul quand rien n'a été saisi. */
  describe(): string {
    const label = DELIVERED_SUPPLEMENT_REASON_LABELS[this.code];
    return this.text === "" ? label : `${label}${SEPARATOR}${this.text}`;
  }
}
