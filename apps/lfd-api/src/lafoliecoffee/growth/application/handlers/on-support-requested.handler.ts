import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import {
  SUPPORT_REQUESTED,
  SupportRequestedEvent,
} from "../../../account/domain/events/support-requested.event.js";
import { ACTIVITY_TYPES } from "../../domain/activity-event.js";
import { ActivityRecorder } from "../../domain/ports/activity-recorder.js";
import { labelOf, subjectOf } from "./on-support-activity-support.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const RECORD_SUPPORT_REQUESTED = "lfc.growth.record-support-requested";

/**
 * Journalise le **dépôt** d'une demande de contact — le premier des deux
 * instants dont l'écart fait le délai de traitement (voir
 * `on-support-activity-support.ts`). La clé par demande tient un message rejoué.
 */
@Injectable()
@DurableHandler({ type: SUPPORT_REQUESTED, subscriber: RECORD_SUPPORT_REQUESTED })
export class OnSupportRequested implements DurableSubscriber {
  constructor(private readonly recorder: ActivityRecorder) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const event = SupportRequestedEvent.fromPayload(delivery.payload);
    await this.recorder.record({
      type: ACTIVITY_TYPES.supportRequested,
      ...subjectOf(event.companyId, event.requestedByUserId),
      occurredAt: event.requestedAt,
      idempotencyKey: `${ACTIVITY_TYPES.supportRequested}:${event.supportRequestId}`,
      payload: {
        ...labelOf(event.subjectLabel),
        supportRequestId: event.supportRequestId,
        channel: event.channel,
      },
    });
  }
}
