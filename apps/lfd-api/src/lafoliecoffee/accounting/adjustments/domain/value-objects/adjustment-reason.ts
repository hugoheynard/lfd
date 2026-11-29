import {
  ADJUSTMENT_REASON_TEXT_MAX,
  HANDOVER_ADJUSTMENT_REASON_LABELS,
  type HandoverAdjustmentReasonCode,
} from "@lfd/contracts";

import { AdjustmentReasonInvalidError } from "../errors/adjustment-errors.js";

/** Le séparateur du libellé et du texte saisi, dans le motif en toutes lettres. */
const SEPARATOR = " — ";

/** Le seul motif qui ne dit rien par lui-même : il demande un texte. */
const OTHER: HandoverAdjustmentReasonCode = "other";

/**
 * **Le motif d'un rattrapage** — un code d'une liste fermée, que le taux de
 * commandes sans rattrapage détaille, et un texte libre, obligatoire pour
 * « Autre ». Le motif en toutes lettres (« Scan raté — le lecteur était
 * en panne ») est ce que lisent la trace, l'attestation du retrait et la
 * cloche.
 */
export class AdjustmentReason {
  private constructor(
    readonly code: HandoverAdjustmentReasonCode,
    readonly text: string,
  ) {}

  /** @throws {AdjustmentReasonInvalidError} « Autre » sans texte, ou un texte trop long. */
  static of(code: HandoverAdjustmentReasonCode, rawText: string): AdjustmentReason {
    const text = rawText.trim();
    if (code === OTHER && text === "") {
      throw new AdjustmentReasonInvalidError(
        "Le motif « Autre » demande une explication : dites en quelques mots pourquoi le geste n'a pas été fait à l'heure.",
      );
    }
    if (text.length > ADJUSTMENT_REASON_TEXT_MAX) {
      throw new AdjustmentReasonInvalidError(
        `L'explication dépasse ${String(ADJUSTMENT_REASON_TEXT_MAX)} caractères : raccourcissez-la.`,
      );
    }
    return new AdjustmentReason(code, text);
  }

  /** « Libellé — texte », ou le libellé seul quand rien n'a été saisi. */
  describe(): string {
    const label = HANDOVER_ADJUSTMENT_REASON_LABELS[this.code];
    return this.text === "" ? label : `${label}${SEPARATOR}${this.text}`;
  }
}
