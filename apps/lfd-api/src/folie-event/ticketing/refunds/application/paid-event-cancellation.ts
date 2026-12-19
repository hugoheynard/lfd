import { Injectable } from "@nestjs/common";

import {
  PaidEventCancellations,
  type PaidCancellationRequest,
} from "../../../programme/channels/index.js";
import { CancelledEventTickets } from "../../tickets/application/cancelled-event-tickets.js";
import { EventCancellation } from "../domain/event-cancellation.js";
import { CancellationPreviewReader } from "../domain/ports/cancellation-preview.reader.js";
import { EventCancellationRepository } from "../domain/ports/event-cancellation.repository.js";

/**
 * **La décision d'annuler une soirée payante** (`plan-e5.md`, § 6.4), tenue
 * par la billetterie pour le programme, dans la transaction de l'annulation,
 * l'événement verrouillé en exclusif : l'aperçu se relit sous ce verrou, la
 * décision s'écrit s'il dit encore ce que la personne a lu, et les billets
 * gratuits et offerts s'annulent. Aucun billet payé n'est touché ici :
 * l'exécuteur (`EventCancellationRefunds`) les rembourse ensuite.
 */
@Injectable()
export class PaidEventCancellationDesk extends PaidEventCancellations {
  constructor(
    private readonly previews: CancellationPreviewReader,
    private readonly cancellations: EventCancellationRepository,
    private readonly tickets: CancelledEventTickets,
  ) {
    super();
  }

  /** @throws {CancellationPreviewOutdatedError} l'aperçu lu ne dit plus ce que la base dit. */
  async decide({
    event,
    cancellationId,
    decidedBy,
    at,
    seen,
  }: PaidCancellationRequest): Promise<void> {
    const current = await this.previews.ofEvent(event.eventId, event.legalEntityId);
    const cancellation = EventCancellation.decide({
      id: cancellationId,
      eventId: event.eventId,
      legalEntityId: event.legalEntityId,
      decidedBy,
      at,
      seen,
      current,
    });
    await this.cancellations.add(cancellation);
    await this.tickets.cancelUnpaid(event, at);
  }
}
