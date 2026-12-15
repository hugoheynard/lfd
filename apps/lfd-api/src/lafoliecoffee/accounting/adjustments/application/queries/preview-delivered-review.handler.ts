import type { DeliveredReviewPreviewView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DeliveredReviewDesk } from "../../../../delivery-notes/domain/ports/delivered-review.desk.js";
import {
  legacyRefusalOf,
  reviewOf,
  seenDocumentOf,
} from "../gestures/delivered-review.executor.js";
import { PreviewDeliveredReviewQuery } from "./preview-delivered-review.query.js";

/**
 * **L'aperçu de « Revoir le bon remis »** : le bon remis ligne à ligne avant
 * et après, le complément au prix de la passation, la remise de plafond, ce
 * que le client paie avant et après, et les chiffres HT de l'écran (`figures`) — ou le refus que les bons de
 * livraison et les commandes diraient. Sans verrou ni écriture : le guichet
 * que les bons publient (`DeliveredReviewDesk.preview`), la même fonction que
 * le geste.
 *
 * @throws {OrderNotFoundError} commande inconnue.
 * @throws {DeliveredReviewInputInvalidError} la saisie se contredit.
 */
@QueryHandler(PreviewDeliveredReviewQuery)
export class PreviewDeliveredReviewHandler implements IQueryHandler<
  PreviewDeliveredReviewQuery,
  DeliveredReviewPreviewView
> {
  constructor(private readonly desk: DeliveredReviewDesk) {}

  async execute(query: PreviewDeliveredReviewQuery): Promise<DeliveredReviewPreviewView> {
    const legacy = legacyRefusalOf(query.review);
    if (legacy !== null) {
      return legacy;
    }
    const preview = await this.desk.preview(query.orderId, reviewOf(query.review));
    if (preview.kind === "refused") {
      return preview;
    }
    return {
      kind: "possible",
      seen: seenDocumentOf(preview.seen),
      noteNumber: preview.noteNumber,
      correctionLines: preview.correctionLines.map((line) => ({ ...line })),
      receivedOn: preview.receivedOn,
      pricedAsOf: preview.pricedAsOf?.toISOString() ?? null,
      pricedToday: preview.pricedToday,
      supplementLines: preview.supplementLines.map((line) => ({ ...line })),
      discountCents: preview.discountCents,
      totalBeforeCents: preview.totalBeforeCents,
      totalAfterCents: preview.totalAfterCents,
      ...(preview.withoutMoney === null ? {} : { withoutMoney: { ...preview.withoutMoney } }),
      ...(preview.figures === null ? {} : { figures: preview.figures }),
    };
  }
}
