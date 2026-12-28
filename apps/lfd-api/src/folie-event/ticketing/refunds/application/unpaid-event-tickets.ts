import { Injectable } from "@nestjs/common";

import { TicketsOfCancelledEvent, type CancelledEvent } from "../../../programme/channels/index.js";
import { CancelledEventTickets } from "../../tickets/application/cancelled-event-tickets.js";
import { EventHoldsPaidTicketsError } from "../domain/event-cancellation-errors.js";
import { holdsMoney } from "../domain/event-cancellation.js";
import { CancellationPreviewReader } from "../domain/ports/cancellation-preview.reader.js";

/**
 * **L'annulation simple d'une soirée ne garde jamais d'argent**
 * (`plan-e4.md`, § 14.2). Ce que le programme demande, tenu par la
 * billetterie : le compte de l'aperçu se relit sous le verrou exclusif de
 * l'événement, et la soirée qui a des acheteurs passe par l'annulation qui les
 * rembourse (`PaidEventCancellationDesk`). Le prix du moment n'y change rien :
 * un tarif payant repassé à 0 € garde ses acheteurs.
 */
@Injectable()
export class UnpaidEventTickets extends TicketsOfCancelledEvent {
  constructor(
    private readonly previews: CancellationPreviewReader,
    private readonly tickets: CancelledEventTickets,
  ) {
    super();
  }

  /** @throws {EventHoldsPaidTicketsError} la soirée a des acheteurs à rembourser. */
  async cancelAll(event: CancelledEvent, at: Date): Promise<void> {
    if (holdsMoney(await this.previews.ofEvent(event.eventId, event.legalEntityId))) {
      throw new EventHoldsPaidTicketsError();
    }
    await this.tickets.cancelAll(event, at);
  }
}
