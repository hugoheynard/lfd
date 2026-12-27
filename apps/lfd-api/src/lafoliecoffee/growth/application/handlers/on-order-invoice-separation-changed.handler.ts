import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import {
  ORDER_INVOICE_SEPARATION_CHANGED,
  OrderInvoiceSeparationChangedEvent,
} from "../../../orders/domain/events/order-invoice-separation-changed.event.js";
import { ACTIVITY_TYPES } from "../../domain/activity-event.js";
import { ActivityRecorder } from "../../domain/ports/activity-recorder.js";
import { ActorNamer } from "../../domain/ports/actor-namer.js";
import { CustomerNamer } from "../../domain/ports/customer-namer.js";
import { customerLabel, staffCitation } from "./order-fact-names.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const RECORD_ORDER_INVOICE_SEPARATION_CHANGED =
  "lfc.growth.record-order-invoice-separation-changed";

/**
 * Abonné du journal : `order.invoice_separation_changed` → le témoin du choix
 * de facture d'une commande. Le sujet est le client ; la charge dit qui a
 * choisi, sous son nom du moment, et dans quel sens. Durable : la clé garde un
 * témoin par changement.
 */
@Injectable()
@DurableHandler({
  type: ORDER_INVOICE_SEPARATION_CHANGED,
  subscriber: RECORD_ORDER_INVOICE_SEPARATION_CHANGED,
})
export class OnOrderInvoiceSeparationChanged implements DurableSubscriber {
  constructor(
    private readonly recorder: ActivityRecorder,
    private readonly customers: CustomerNamer,
    private readonly actors: ActorNamer,
  ) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const event = OrderInvoiceSeparationChangedEvent.fromPayload(delivery.payload);
    const subject = await customerLabel(this.customers, event.placedByUserId);
    await this.recorder.record({
      type: ACTIVITY_TYPES.orderInvoiceSeparationChanged,
      subjectType: "user",
      subjectId: event.placedByUserId,
      idempotencyKey: `${ACTIVITY_TYPES.orderInvoiceSeparationChanged}:${event.orderId}:${event.changeId}`,
      payload: {
        ...subject,
        orderId: event.orderId,
        orderNumber: event.orderNumber,
        changedBy: await staffCitation(this.actors, event.changedByStaffId),
        separate: event.separate,
      },
    });
  }
}
