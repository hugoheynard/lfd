import type { DeliveredReviewSeenView } from "@lfd/contracts";

import {
  DeliveredReviewDesk,
  type DeliveredReviewClosed,
  type DeliveredReviewDeskRequest,
  type DeliveredReviewPreview,
} from "../../../../delivery-notes/domain/ports/delivered-review.desk.js";
import type { DeliveredReviewSaid } from "../../../../delivery-notes/domain/services/delivered-review-lines.js";

/** Ce que l'aperçu montre par défaut : le bon baisse, un complément au prix du remplaçant. */
export const REVIEW_SEEN: DeliveredReviewSeenView = {
  correction: { billableBeforeCents: 2_015, billableAfterCents: 1_593 },
  supplement: {
    totalHtCents: 400,
    totalCents: 422,
    unitPrices: [{ sku: "PAI", unitPriceMillicents: 200_000 }],
  },
  extrasSupplement: null,
  gestureSupplement: null,
  ceilingCents: 0,
  replacementPricing: "replacement",
};

/**
 * Le guichet de la revue, joué : l'aperçu rend `answer`, le geste lève la
 * prochaine erreur de `failures`, sinon garde la demande et rend le complément.
 */
export class ScriptedDeliveredReviewDesk extends DeliveredReviewDesk {
  answer: DeliveredReviewPreview = {
    kind: "possible",
    seen: REVIEW_SEEN,
    noteNumber: "BL-142-1",
    correctionLines: [],
    receivedOn: "2030-01-10",
    pricedAsOf: new Date(500),
    pricedToday: false,
    supplementLines: [],
    discountCents: 0,
    totalBeforeCents: 2_015,
    totalAfterCents: 2_015,
    withoutMoney: null,
    figures: {
      beforeCents: 1_910,
      afterCents: 1_910,
      diffCents: 0,
      remainderCents: 0,
      gestureCents: 0,
      lines: [],
      extras: [],
      changes: [],
    },
  };
  readonly previews: { readonly orderId: string; readonly review: DeliveredReviewSaid }[] = [];
  readonly requests: DeliveredReviewDeskRequest[] = [];
  readonly failures: Error[] = [];

  preview(orderId: string, review: DeliveredReviewSaid): Promise<DeliveredReviewPreview> {
    this.previews.push({ orderId, review });
    return Promise.resolve(this.answer);
  }

  close(request: DeliveredReviewDeskRequest): Promise<DeliveredReviewClosed> {
    const failure = this.failures.shift();
    if (failure !== undefined) {
      return Promise.reject(failure);
    }
    this.requests.push(request);
    return Promise.resolve({
      supplementOrderId: "ord_supplement",
      supplementOrderNumber: "ORD-160",
    });
  }
}
