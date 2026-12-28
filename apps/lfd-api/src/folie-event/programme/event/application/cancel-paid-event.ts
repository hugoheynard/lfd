import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  PaidEventCancellations,
  type SeenCancellationPreview,
} from "../../channels/paid-event-cancellations.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { eventFact, moveEvent } from "./event-support.js";

export class CancelPaidEventCommand {
  constructor(
    readonly id: string,
    readonly reason: string,
    readonly version: number,
    readonly seen: SeenCancellationPreview,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Annuler une soirée payante et rembourser ses acheteurs** (`plan-e5.md`,
 * § 6.4). Une transaction, l'événement verrouillé en exclusif : l'événement
 * passe annulé — plus aucune garde ne s'y prend, un paiement qui arrive est
 * refusé —, la décision s'écrit si l'aperçu lu dit encore ce que la base dit,
 * et les billets gratuits et offerts s'annulent. Les billets payés restent à
 * l'exécuteur de la billetterie, qui rembourse ensuite commande par commande.
 *
 * Rejouée pour le même motif, l'annulation ne refait rien, sa décision non plus.
 */
@CommandHandler(CancelPaidEventCommand)
export class CancelPaidEventHandler implements ICommandHandler<CancelPaidEventCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly cancellations: PaidEventCancellations,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {EventNotFoundError} l'événement n'existe pas, ou est hors du mur.
   * @throws {CancellationPreviewOutdatedError} l'aperçu lu ne dit plus ce que la base dit.
   */
  execute(command: CancelPaidEventCommand): Promise<void> {
    return moveEvent({ desk: this.desk, events: this.events }, command, async (event) => {
      const reason = event.cancel(command.reason, command.version);
      if (reason === null) {
        return null;
      }
      const { id: eventId, legalEntityId } = event;
      await this.cancellations.decide({
        event: { eventId, legalEntityId },
        cancellationId: this.ids.next(),
        decidedBy: command.staffUserId,
        at: this.clock.now(),
        seen: command.seen,
      });
      return eventFact(event, EVENT_FACTS.cancelled, { reason });
    });
  }
}
