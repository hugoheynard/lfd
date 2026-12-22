import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import {
  COMPANY_STEP_REACHED,
  CompanyStepReachedEvent,
} from "../../../account/domain/events/company-step-reached.event.js";
import { ACTIVITY_TYPES } from "../../domain/activity-event.js";
import { ActivityRecorder } from "../../domain/ports/activity-recorder.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const RECORD_COMPANY_STEP_REACHED = "lfc.growth.record-company-step-reached";

/**
 * Abonné du journal : `company.step_reached` → une ligne d'activité sur la
 * société, une **par étape**. La clé d'idempotence inclut l'étape → refranchir
 * la même pièce ou rejouer le message ne rejournalise pas (on garde la PREMIÈRE
 * fois où elle a été atteinte, ce qui alimente la complétion et le délai des
 * frictions).
 */
@Injectable()
@DurableHandler({ type: COMPANY_STEP_REACHED, subscriber: RECORD_COMPANY_STEP_REACHED })
export class OnCompanyStepReached implements DurableSubscriber {
  constructor(private readonly recorder: ActivityRecorder) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const event = CompanyStepReachedEvent.fromPayload(delivery.payload);
    await this.recorder.record({
      type: ACTIVITY_TYPES.companyStepReached,
      subjectType: "company",
      subjectId: event.companyId,
      idempotencyKey: `${ACTIVITY_TYPES.companyStepReached}:${event.step}:${event.companyId}`,
      payload: { subjectLabel: event.companyName, step: event.step },
    });
  }
}
