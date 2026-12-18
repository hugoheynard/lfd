import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import {
  SUPPORT_HANDLED,
  SupportHandledEvent,
} from "../../../account/domain/events/support-handled.event.js";
import { ACTIVITY_TYPES } from "../../domain/activity-event.js";
import { ActivityRecorder } from "../../domain/ports/activity-recorder.js";
import { labelOf, subjectOf } from "./on-support-activity-support.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const RECORD_SUPPORT_HANDLED = "lfc.growth.record-support-handled";

/**
 * Journalise la **clôture** d'une demande de contact — le second des deux
 * instants dont l'écart fait le délai de traitement (voir
 * `on-support-activity-support.ts`). La clé par demande tient un message rejoué.
 */
@Injectable()
@DurableHandler({ type: SUPPORT_HANDLED, subscriber: RECORD_SUPPORT_HANDLED })
export class OnSupportHandled implements DurableSubscriber {
  constructor(private readonly recorder: ActivityRecorder) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const event = SupportHandledEvent.fromPayload(delivery.payload);
    await this.recorder.record({
      type: ACTIVITY_TYPES.supportHandled,
      ...subjectOf(event.companyId, event.requestedByUserId),
      occurredAt: event.handledAt,
      idempotencyKey: `${ACTIVITY_TYPES.supportHandled}:${event.supportRequestId}`,
      payload: { ...labelOf(event.subjectLabel), supportRequestId: event.supportRequestId },
    });
  }
}
