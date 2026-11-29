import {
  ADJUSTMENT_REASON_TEXT_MAX,
  SUBSTITUTION_REASON_CODES,
  SUBSTITUTION_REASON_LABELS,
  type SubstitutionReasonCode,
} from "@lfd/contracts";

import { AdjustmentReasonInvalidError } from "../errors/adjustment-errors.js";

/** Le séparateur du libellé et du texte saisi, comme le motif des autres rattrapages. */
const SEPARATOR = " — ";

/** Le seul motif qui ne dit rien par lui-même : il demande un texte. */
const OTHER: SubstitutionReasonCode = "other";

/**
 * **Le motif d'un remplacement d'article** (`plan-pointage-avant-facture.md`,
 * § 35, partie 7) — un code de la liste du geste, que le taux de commandes
 * sans rattrapage détaille, et un texte libre, obligatoire pour « Autre ». Le
 * motif en toutes lettres (« Article remplacé non saisi — plus de baguettes,
 * deux pains de campagne à la place ») est ce que lisent la trace, la
 * correction du bon, le lien du complément et la cloche.
 */
export class SubstitutionReason {
  private constructor(
    readonly code: SubstitutionReasonCode,
    readonly text: string,
  ) {}

  /** @throws {AdjustmentReasonInvalidError} hors liste, « Autre » sans texte, ou un texte trop long. */
  static of(rawCode: string, rawText: string): SubstitutionReason {
    const code = SUBSTITUTION_REASON_CODES.find((known) => known === rawCode);
    if (code === undefined) {
      throw new AdjustmentReasonInvalidError(
        `Le motif « ${rawCode} » n'est pas un motif de remplacement : choisissez « article remplacé non saisi » ou « autre ».`,
      );
    }
    const text = rawText.trim();
    if (code === OTHER && text === "") {
      throw new AdjustmentReasonInvalidError(
        "Le motif « Autre » demande une explication : dites en quelques mots pourquoi le remplacement n'a pas été saisi.",
      );
    }
    if (text.length > ADJUSTMENT_REASON_TEXT_MAX) {
      throw new AdjustmentReasonInvalidError(
        `L'explication dépasse ${String(ADJUSTMENT_REASON_TEXT_MAX)} caractères : raccourcissez-la.`,
      );
    }
    return new SubstitutionReason(code, text);
  }

  /** « Libellé — texte », ou le libellé seul quand rien n'a été saisi. */
  describe(): string {
    const label = SUBSTITUTION_REASON_LABELS[this.code];
    return this.text === "" ? label : `${label}${SEPARATOR}${this.text}`;
  }
}
