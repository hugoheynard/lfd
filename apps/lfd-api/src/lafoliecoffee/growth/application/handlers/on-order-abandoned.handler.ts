import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import {
  ORDER_ABANDONED,
  OrderAbandonedEvent,
} from "../../../orders/domain/events/order-abandoned.event.js";
import { ACTIVITY_TYPES } from "../../domain/activity-event.js";
import { ActivityRecorder } from "../../domain/ports/activity-recorder.js";
import { CustomerNamer } from "../../domain/ports/customer-namer.js";
import { customerLabel } from "./order-fact-names.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const RECORD_ORDER_ABANDONED = "lfc.growth.record-order-abandoned";

/**
 * Abonné du journal : `order.abandoned` → le témoin immuable d'un **abandon de
 * règlement**.
 *
 * Même raison que le colisage et le retrait : l'annulation ne vit sinon que
 * sur une colonne qu'on peut réécrire, et c'est précisément ce qu'on cherchera
 * le jour où un client dira n'avoir jamais annulé.
 *
 * `record` et non `recordOrFail` : une table analytique indisponible n'a pas à
 * rendre l'abandon impossible — Stripe a déjà annulé l'intention. La clé
 * `order.abandoned:<orderId>` tient un message rejoué : une seule trace.
 */
@Injectable()
@DurableHandler({ type: ORDER_ABANDONED, subscriber: RECORD_ORDER_ABANDONED })
export class OnOrderAbandoned implements DurableSubscriber {
  constructor(
    private readonly recorder: ActivityRecorder,
    private readonly customers: CustomerNamer,
  ) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const event = OrderAbandonedEvent.fromPayload(delivery.payload);
    const subject = await customerLabel(this.customers, event.placedByUserId);
    await this.recorder.record({
      type: ACTIVITY_TYPES.orderAbandoned,
      subjectType: "user",
      subjectId: event.placedByUserId,
      idempotencyKey: `${ACTIVITY_TYPES.orderAbandoned}:${event.orderId}`,
      payload: {
        ...subject,
        orderId: event.orderId,
        orderNumber: event.orderNumber,
        outcome: event.outcome,
      },
    });
  }
}
