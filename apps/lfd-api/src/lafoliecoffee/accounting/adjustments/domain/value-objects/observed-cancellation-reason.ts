import {
  ADJUSTMENT_REASON_TEXT_MAX,
  OBSERVED_CANCELLATION_CAUSE_LABELS,
  type ObservedCancellationCause,
} from "@lfd/contracts";

import { AdjustmentReasonInvalidError } from "../errors/adjustment-errors.js";

/** La seule cause qui ne dit rien par elle-même : elle demande sa précision. */
const OTHER: ObservedCancellationCause = "other";

/** Le séparateur du libellé et du texte saisi, comme le motif des autres rattrapages. */
const SEPARATOR = " — ";

/**
 * **Le motif d'une annulation constatée** — sa cause, la liste fermée que le
 * taux détaille comme les motifs des autres rattrapages, et un texte libre
 * facultatif : la cause dit déjà pourquoi — sauf « Autre », qui ne dit rien
 * par elle-même et demande sa précision (décidé par Hugo le 2026-11-30). Le motif en toutes lettres
 * (« Client absent — personne au comptoir ») est ce que lisent la trace, la
 * commande annulée et la cloche.
 */
export class ObservedCancellationReason {
  private constructor(
    readonly code: ObservedCancellationCause,
    readonly text: string,
  ) {}

  /** @throws {AdjustmentReasonInvalidError} « Autre » sans précision, ou un texte trop long. */
  static of(code: ObservedCancellationCause, rawText: string): ObservedCancellationReason {
    const text = rawText.trim();
    if (code === OTHER && text === "") {
      throw new AdjustmentReasonInvalidError(
        "La cause « Autre » demande une précision : dites en quelques mots pourquoi la commande ne partira pas.",
      );
    }
    if (text.length > ADJUSTMENT_REASON_TEXT_MAX) {
      throw new AdjustmentReasonInvalidError(
        `L'explication dépasse ${String(ADJUSTMENT_REASON_TEXT_MAX)} caractères : raccourcissez-la.`,
      );
    }
    return new ObservedCancellationReason(code, text);
  }

  /** « Libellé — texte », ou le libellé seul quand rien n'a été saisi. */
  describe(): string {
    const label = OBSERVED_CANCELLATION_CAUSE_LABELS[this.code];
    return this.text === "" ? label : `${label}${SEPARATOR}${this.text}`;
  }
}
