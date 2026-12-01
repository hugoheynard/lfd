import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import {
  type ExternalNumberCorrectionAuthor,
  ORDER_EXTERNAL_NUMBER_CORRECTED,
  OrderExternalNumberCorrectedEvent,
} from "../../../orders/domain/events/order-external-number-corrected.event.js";
import { ACTIVITY_TYPES } from "../../domain/activity-event.js";
import { ActivityRecorder } from "../../domain/ports/activity-recorder.js";
import { ActorNamer } from "../../domain/ports/actor-namer.js";
import { CustomerNamer } from "../../domain/ports/customer-namer.js";
import { customerLabel, staffCitation } from "./order-fact-names.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const RECORD_ORDER_EXTERNAL_NUMBER_CORRECTED =
  "b2b.growth.record-order-external-number-corrected";

/**
 * Abonné du journal : `order.external_number_corrected` → **le témoin d'une
 * correction de la référence de commande du client** (§ 3, § 3). Le sujet est
 * le client ; la charge dit qui a corrigé — la fiche staff sous son nom du
 * moment, ou le client lui-même —, l'avant et l'après. Durable : la clé garde
 * un témoin par correction.
 */
@Injectable()
@DurableHandler({
  type: ORDER_EXTERNAL_NUMBER_CORRECTED,
  subscriber: RECORD_ORDER_EXTERNAL_NUMBER_CORRECTED,
})
export class OnOrderExternalNumberCorrected implements DurableSubscriber {
  constructor(
    private readonly recorder: ActivityRecorder,
    private readonly customers: CustomerNamer,
    private readonly actors: ActorNamer,
  ) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const event = OrderExternalNumberCorrectedEvent.fromPayload(delivery.payload);
    const subject = await customerLabel(this.customers, event.placedByUserId);
    await this.recorder.record({
      type: ACTIVITY_TYPES.orderExternalNumberCorrected,
      subjectType: "user",
      subjectId: event.placedByUserId,
      idempotencyKey: `${ACTIVITY_TYPES.orderExternalNumberCorrected}:${event.orderId}:${event.correctionId}`,
      payload: {
        ...subject,
        orderId: event.orderId,
        orderNumber: event.orderNumber,
        ...(await this.authorOf(event.author)),
        before: event.before,
        after: event.after,
      },
    });
  }

  /** L'équipe : `correctedBy` ; le client : `correctedBy: null` et `correctedByCustomer`. */
  private async authorOf(author: ExternalNumberCorrectionAuthor): Promise<Record<string, unknown>> {
    if (author.kind === "staff") {
      return { correctedBy: await staffCitation(this.actors, author.staffUserId) };
    }
    const named = await customerLabel(this.customers, author.userId);
    return {
      correctedBy: null,
      correctedByCustomer:
        named.subjectLabel === undefined
          ? author.userId
          : { id: author.userId, name: named.subjectLabel },
    };
  }
}
