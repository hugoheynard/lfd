import {
  ADJUSTMENT_REASON_TEXT_MAX,
  DELIVERED_REVIEW_REASON_CODES,
  DELIVERED_REVIEW_REASON_LABELS,
  type DeliveredReviewLinePart,
  type DeliveredReviewReasonCode,
} from "@lfd/contracts";

import { AdjustmentReasonInvalidError } from "../errors/adjustment-errors.js";

/** Le séparateur du libellé et du texte saisi, comme le motif des autres rattrapages. */
const SEPARATOR = " — ";

/** Le seul motif qui ne dit rien par lui-même : il demande un texte. */
const OTHER: DeliveredReviewReasonCode = "other";

/** Les mots qui nomment une ligne dans un refus. */
const PART_WORDS: Readonly<Record<DeliveredReviewLinePart, string>> = {
  correction: "le livré de",
  replacement: "le remplacement de",
  extra: "l'article en plus",
};

/**
 * **Le motif d'une revue du bon remis** (`plan-revoir-le-bon-remis.md`, § 2.8)
 * — un code de sa liste (l'union des trois gestes qu'elle réunit, et les
 * motifs de qualité, de production et de préparation), et un texte libre,
 * obligatoire pour « Autre ». Sert au motif commun de la proposition comme au
 * motif propre d'une ligne ; le motif en toutes lettres est ce que lisent la
 * trace, la correction du bon, le lien du complément et la cloche.
 */
export class DeliveredReviewReason {
  private constructor(
    readonly code: DeliveredReviewReasonCode,
    readonly text: string,
  ) {}

  /**
   * `line` nomme la ligne d'un motif propre dans le refus ; absent : le motif commun.
   *
   * @throws {AdjustmentReasonInvalidError} hors liste, « Autre » sans texte, ou un texte trop long.
   */
  static of(
    rawCode: string,
    rawText: string,
    line?: { readonly part: DeliveredReviewLinePart; readonly sku: string },
  ): DeliveredReviewReason {
    const where = line === undefined ? "" : ` (${PART_WORDS[line.part]} ${line.sku})`;
    const code = DELIVERED_REVIEW_REASON_CODES.find((known) => known === rawCode);
    if (code === undefined) {
      throw new AdjustmentReasonInvalidError(
        `Le motif « ${rawCode} »${where} n'est pas un motif de revue du bon : choisissez un motif de la liste.`,
      );
    }
    const text = rawText.trim();
    if (code === OTHER && text === "") {
      throw new AdjustmentReasonInvalidError(
        `Le motif « Autre »${where} demande une explication : dites en quelques mots pourquoi l'écart n'a pas été saisi.`,
      );
    }
    if (text.length > ADJUSTMENT_REASON_TEXT_MAX) {
      throw new AdjustmentReasonInvalidError(
        `L'explication${where} dépasse ${String(ADJUSTMENT_REASON_TEXT_MAX)} caractères : raccourcissez-la.`,
      );
    }
    return new DeliveredReviewReason(code, text);
  }

  /** « Libellé — texte », ou le libellé seul quand rien n'a été saisi. */
  describe(): string {
    const label = DELIVERED_REVIEW_REASON_LABELS[this.code];
    return this.text === "" ? label : `${label}${SEPARATOR}${this.text}`;
  }
}

/** Le motif propre d'une ligne, tel que la trace et le journal le gardent. */
export interface LineReason {
  readonly part: DeliveredReviewLinePart;
  readonly sku: string;
  readonly reasonCode: string;
  /** « Libellé — texte ». */
  readonly reason: string;
}
