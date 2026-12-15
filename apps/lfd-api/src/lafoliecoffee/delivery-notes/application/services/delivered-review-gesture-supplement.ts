import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import type { DeliveryNoteOrderProgress } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import type { DeliveredSupplementPlaced } from "../../../orders/supplement/domain/ports/delivered-supplement.desk.js";
import {
  DeliveredSupplementPlacing,
  type PreparedSupplement,
  type SupplementPlacingRequest,
  type SupplementQuote,
} from "../../../orders/supplement/domain/ports/delivered-supplement-placing.js";
import type { SupplementOutcome } from "../../../orders/supplement/domain/services/supplement-outcome.js";
import { DeliveredReviewUnpricedLineError } from "../../domain/errors/delivered-review-errors.js";
import { OrderGestureRecordedEvent } from "../../domain/events/order-gesture-recorded.event.js";
import {
  gesturesOf,
  reviewGesturesOf,
  type ReviewGesture,
} from "../../domain/services/delivered-review-gestures.js";
import type { DeliveredReviewSaid } from "../../domain/services/delivered-review-lines.js";

/** Ce que l'écriture tient de la revue : qui, quelle proposition, quel motif, et les gestes jugés. */
export type GesturePlacingRequest = Omit<SupplementPlacingRequest, "substitution" | "kind"> & {
  readonly gestures: readonly ReviewGesture[];
};

/**
 * **Le complément « geste » d'une revue du bon remis**
 * (`plan-geste-commercial.md`, §§ 2.1, 2.3 et 6) — ses deux temps, par le port
 * que les commandes publient (`DeliveredSupplementPlacing`) sans en refaire
 * les règles.
 *
 * Hors verrou, la cotation : les articles des gestes, au prix de la commande
 * (palier de ce qui était remis avant la revue, remises rejouées), chacun
 * réduit par son geste — un geste sous la limite de prix est refusé ici, avec
 * le maximum. Sous le verrou de l'appelant, l'écriture : le complément et son
 * lien `gesture`, puis le fait `order.gesture_recorded`, dans la même unité.
 */
@Injectable()
export class DeliveredReviewGestureSupplement {
  constructor(
    private readonly supplements: DeliveredSupplementPlacing,
    private readonly events: DomainEventPublisher,
  ) {}

  /** `null` : la revue ne porte aucun geste. Chaque ligne garde l'unité de sa ligne de commande. */
  quote(
    order: DeliveryNoteOrderProgress,
    review: DeliveredReviewSaid,
    staffUserId: string,
  ): Promise<SupplementQuote | null> {
    const said = gesturesOf(review);
    if (said.length === 0) {
      return Promise.resolve(null);
    }
    const judged = reviewGesturesOf(
      order.orderNumber,
      said,
      review.extras.map((line) => line.sku),
    );
    const unitOf = (sku: string) =>
      order.lines.find((line) => line.sku === sku)?.saleUnit ?? "piece";
    return this.supplements.quote(
      order.orderId,
      judged.map(({ sku, quantity }) => ({ sku, quantity, saleUnit: unitOf(sku) })),
      staffUserId,
      new Map(judged.map((line) => [line.sku, line.gesture])),
    );
  }

  async record(
    prepared: PreparedSupplement,
    outcome: SupplementOutcome,
    request: GesturePlacingRequest,
  ): Promise<DeliveredSupplementPlaced> {
    const { gestures, ...placing } = request;
    const placed = await this.supplements.placeLocked(prepared, outcome, {
      ...placing,
      kind: "gesture",
    });
    await this.events.publishTraced(
      new OrderGestureRecordedEvent({
        originOrderId: prepared.record.orderId,
        originOrderNumber: prepared.record.orderNumber,
        supplementOrderId: placed.supplementOrderId,
        supplementOrderNumber: placed.supplementOrderNumber,
        proposalId: request.proposalId,
        lines: gestures.map(({ sku, quantity, gesture }) => {
          const line = outcome.lines.find((one) => one.sku === sku);
          if (line?.chainUnitMillicents === undefined) {
            throw new DeliveredReviewUnpricedLineError(prepared.record.orderNumber, sku);
          }
          return {
            sku,
            quantity,
            mode: gesture.mode,
            ...(gesture.mode === "offered" ? {} : { value: gesture.value }),
            chainUnitMillicents: line.chainUnitMillicents,
            unitPriceMillicents: line.unitPriceMillicents,
            reasonCode: gesture.reasonCode,
          };
        }),
        totalHtCents: outcome.seen.totalHtCents,
        totalCents: outcome.seen.totalCents,
      }),
    );
    return placed;
  }
}
