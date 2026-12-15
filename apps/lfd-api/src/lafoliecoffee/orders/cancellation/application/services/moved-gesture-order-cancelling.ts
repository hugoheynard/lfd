import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { AccountOrderEngagement } from "../../../domain/ports/account-order-engagement.js";
import {
  MovedGestureOrderEngagedError,
  MovedGestureOrderNotCancelledError,
} from "../../domain/errors/moved-gesture-order-errors.js";
import { OrderGestureMovedToNoteEvent } from "../../domain/events/order-gesture-moved-to-note.event.js";
import {
  MovedGestureOrderCanceller,
  type MovedGestureOrderRequest,
} from "../../domain/ports/moved-gesture-order.canceller.js";
import { MovedGestureOrderRepository } from "../../domain/ports/moved-gesture-order.repository.js";

/**
 * L'implémentation de {@link MovedGestureOrderCanceller} : l'engagement relu
 * sous le verrou de l'appelant, l'écriture conditionnée, la ligne
 * d'encaissement fermée, puis le fait — dans l'unité de la revue.
 */
@Injectable()
export class MovedGestureOrderCancelling extends MovedGestureOrderCanceller {
  constructor(
    private readonly orders: MovedGestureOrderRepository,
    private readonly engagements: AccountOrderEngagement,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
  ) {
    super();
  }

  async cancelMovedToNote(request: MovedGestureOrderRequest): Promise<void> {
    const engagement = await this.engagements.engagementOf(request.orderId);
    if (engagement?.kind !== "free") {
      throw new MovedGestureOrderEngagedError(request.orderId);
    }
    const now = this.clock.now();
    const cancelled = await this.orders.cancelMovedToNote({
      orderId: request.orderId,
      keptOrderId: request.keptOrderId,
      cancelledBy: request.staffUserId,
      reason: request.reason,
      cancelledAt: now,
    });
    if (cancelled === null) {
      throw new MovedGestureOrderNotCancelledError(request.orderId);
    }
    await this.engagements.closeForCancellation(request.orderId, cancelled.totalCents, now);
    await this.events.publishTraced(
      new OrderGestureMovedToNoteEvent({
        orderId: request.orderId,
        orderNumber: cancelled.orderNumber,
        originOrderId: request.keptOrderId,
        originOrderNumber: cancelled.keptOrderNumber,
        proposalId: request.proposalId,
        totalHtCents: cancelled.totalHtCents,
        totalCents: cancelled.totalCents,
      }),
    );
  }
}
