import type { DeliveredReviewInputPayload } from "@lfd/contracts";

/** L'aperçu de « Revoir le bon remis », avant de le proposer (`plan-revoir-le-bon-remis.md`, § 2.6). */
export class PreviewDeliveredReviewQuery {
  constructor(
    readonly orderId: string,
    /** Les écarts au bon remis ; leurs motifs ne changent rien à l'aperçu. */
    readonly review: DeliveredReviewInputPayload,
  ) {}
}
