import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { MovedGestureOrderCanceller } from "../../../orders/cancellation/domain/ports/moved-gesture-order.canceller.js";
import { OrderGesturesChangedEvent } from "../../domain/events/order-gestures-changed.event.js";
import type { DeliveredReviewDeskRequest } from "../../domain/ports/delivered-review.desk.js";
import { changesGestures } from "../../domain/services/review-gestures-seen.js";
import type { JudgedReview } from "./delivered-review-judge.js";

type WritingRequest = Pick<
  DeliveredReviewDeskRequest,
  "orderId" | "staffUserId" | "proposalId" | "reason"
>;

/**
 * **Ce que les gestes d'une revue écrivent en plus du bon** — dans l'unité de la
 * revue, sous le verrou de toutes ses commandes. Les gestes eux-mêmes
 * s'écrivent avec la correction (`DeliveredCorrectionWriting`) ; ici, les
 * compléments ramenés s'annulent, et le fait part.
 */
@Injectable()
export class ReviewGestureWriting {
  constructor(
    private readonly orders: MovedGestureOrderCanceller,
    private readonly events: DomainEventPublisher,
  ) {}

  /** AVANT que le bon de l'origine ne se fige : son papier ne renvoie plus à eux. */
  async cancelMoved(judged: JudgedReview, request: WritingRequest): Promise<void> {
    for (const { orderId } of judged.gestures.moved) {
      await this.orders.cancelMovedToNote({
        orderId,
        keptOrderId: request.orderId,
        staffUserId: request.staffUserId,
        proposalId: request.proposalId,
        reason: request.reason,
      });
    }
  }

  /** Rien ne part quand l'état des gestes n'a pas changé. */
  async record(judged: JudgedReview, orderNumber: string, request: WritingRequest): Promise<void> {
    const { seen } = judged.outcome;
    const { noteGestures } = seen;
    if (noteGestures === undefined || !changesGestures({ noteGestures })) {
      return;
    }
    await this.events.publishTraced(
      new OrderGesturesChangedEvent({
        orderId: request.orderId,
        orderNumber,
        proposalId: request.proposalId,
        ...noteGestures,
      }),
    );
  }
}
