import {
  supplementOfferedValueOf,
  type SupplementOutcome,
} from "../../../orders/supplement/domain/services/supplement-outcome.js";
import type { DeliveredReviewPreview } from "../../domain/ports/delivered-review.desk.js";
import {
  deliveredReviewFiguresOf,
  type DeliveredReviewFigures,
} from "../../domain/services/delivered-review-figures.js";
import { withoutMoneyValueChangeOf } from "../../domain/services/without-money-value.js";
import type { JudgedReview, ReviewSupplements } from "./delivered-review-judge.js";

function offeredValueOf(supplement: SupplementOutcome | null): number {
  return supplement === null ? 0 : (supplementOfferedValueOf(supplement)?.valueCents ?? 0);
}

/** L'aperçu, tel que le guichet le rend. */
export function previewOf(
  judged: JudgedReview,
  prepared: ReviewSupplements,
): DeliveredReviewPreview {
  const { outcome, correction } = judged;
  return {
    kind: "possible",
    seen: outcome.seen,
    noteNumber: judged.noteNumber,
    correctionLines: outcome.correction?.lines ?? [],
    receivedOn: judged.receivedOn,
    pricedAsOf: (prepared.main ?? prepared.extras)?.pricedAsOf ?? null,
    pricedToday: prepared.main?.pricedToday === true || prepared.extras?.pricedToday === true,
    supplementLines: supplementLinesOf(judged),
    discountCents:
      (outcome.supplement?.discountCents ?? 0) + (outcome.extrasSupplement?.discountCents ?? 0),
    totalBeforeCents: outcome.totalBeforeCents,
    totalAfterCents: outcome.totalAfterCents,
    withoutMoney:
      correction === null || outcome.correction === null
        ? null
        : withoutMoneyValueChangeOf(
            correction.regime,
            outcome.correction,
            offeredValueOf(outcome.supplement) + offeredValueOf(outcome.extrasSupplement),
          ),
    figures: figuresOf(judged),
  };
}

function supplementLinesOf(judged: JudgedReview) {
  return [
    ...(judged.outcome.supplement?.lines ?? []),
    ...(judged.outcome.extrasSupplement?.lines ?? []),
  ];
}

/**
 * Les chiffres HT : le bon tel que la facture le compte (`noteInvoiced`), et
 * les compléments à leur HT — celui que `seen` compare et que la cible « au
 * prix d'origine » égale, au centime.
 */
function figuresOf(judged: JudgedReview): DeliveredReviewFigures | null {
  const { outcome, noteInvoiced } = judged;
  if (noteInvoiced === null) {
    return null;
  }
  const supplementsCents =
    (outcome.seen.supplement?.totalHtCents ?? 0) +
    (outcome.seen.extrasSupplement?.totalHtCents ?? 0);
  const { before, after, moved } = judged.gestures;
  // Un complément ramené était facturé avant la revue, et ne l'est plus après.
  const movedCents = moved.reduce((sum, order) => sum + order.totalHtCents, 0);
  return deliveredReviewFiguresOf({
    reference: judged.noteNumber,
    request: judged.review,
    ordered: judged.ordered,
    orderedShares: judged.orderedShares,
    noteLines: judged.noteLines,
    supplementLines: supplementLinesOf(judged),
    gestures: { before, after, movedLines: moved.flatMap((order) => order.lines) },
    invoiced: {
      beforeCents: noteInvoiced.beforeCents + movedCents,
      afterCents: noteInvoiced.afterCents + supplementsCents,
    },
  });
}
