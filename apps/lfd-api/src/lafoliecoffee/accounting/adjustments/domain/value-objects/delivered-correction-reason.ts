import {
  ADJUSTMENT_REASON_TEXT_MAX,
  DELIVERED_CORRECTION_REASON_CODES,
  DELIVERED_CORRECTION_REASON_LABELS,
  type DeliveredCorrectionReasonCode,
} from "@lfd/contracts";

import { AdjustmentReasonInvalidError } from "../errors/adjustment-errors.js";

/** Le séparateur du libellé et du texte saisi, comme le motif des autres rattrapages. */
const SEPARATOR = " — ";

/** Le seul motif qui ne dit rien par lui-même : il demande un texte. */
const OTHER: DeliveredCorrectionReasonCode = "other";

/**
 * **Le motif d'un livré corrigé** (`plan-pointage-avant-facture.md`, § 33) —
 * un code de la liste du geste, que le taux de commandes sans rattrapage
 * détaille, et un texte libre, obligatoire pour « Autre ». Le motif en toutes
 * lettres (« Manque non déclaré au départ — deux croissants écrasés ») est ce
 * que lisent la trace, la correction et la cloche.
 */
export class DeliveredCorrectionReason {
  private constructor(
    readonly code: DeliveredCorrectionReasonCode,
    readonly text: string,
  ) {}

  /** @throws {AdjustmentReasonInvalidError} hors liste, « Autre » sans texte, ou un texte trop long. */
  static of(rawCode: string, rawText: string): DeliveredCorrectionReason {
    const code = DELIVERED_CORRECTION_REASON_CODES.find((known) => known === rawCode);
    if (code === undefined) {
      throw new AdjustmentReasonInvalidError(
        `Le motif « ${rawCode} » n'est pas un motif de livré corrigé : choisissez « manque non déclaré au départ » ou « autre ».`,
      );
    }
    const text = rawText.trim();
    if (code === OTHER && text === "") {
      throw new AdjustmentReasonInvalidError(
        "Le motif « Autre » demande une explication : dites en quelques mots pourquoi le livré n'a pas été saisi au départ.",
      );
    }
    if (text.length > ADJUSTMENT_REASON_TEXT_MAX) {
      throw new AdjustmentReasonInvalidError(
        `L'explication dépasse ${String(ADJUSTMENT_REASON_TEXT_MAX)} caractères : raccourcissez-la.`,
      );
    }
    return new DeliveredCorrectionReason(code, text);
  }

  /** « Libellé — texte », ou le libellé seul quand rien n'a été saisi. */
  describe(): string {
    const label = DELIVERED_CORRECTION_REASON_LABELS[this.code];
    return this.text === "" ? label : `${label}${SEPARATOR}${this.text}`;
  }
}
