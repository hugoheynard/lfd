import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { TicketsOfCancelledEvent } from "../../channels/tickets-of-cancelled-event.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { eventFact, moveEvent } from "./event-support.js";

export class CancelEventCommand {
  constructor(
    readonly id: string,
    readonly reason: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Annule pour de bon. Le numéro et l'adresse restent à l'événement.
 *
 * Ses billets s'annulent dans la même transaction, sous le verrou exclusif de
 * l'événement (`plan-e2.md`, § 7) : tout part avec l'annulation, ou rien.
 * Rejouée pour le même motif, l'annulation ne refait rien, ses billets non plus.
 */
@CommandHandler(CancelEventCommand)
export class CancelEventHandler implements ICommandHandler<CancelEventCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly tickets: TicketsOfCancelledEvent,
    private readonly clock: Clock,
  ) {}

  execute(command: CancelEventCommand): Promise<void> {
    return moveEvent({ desk: this.desk, events: this.events }, command, async (event) => {
      const reason = event.cancel(command.reason, command.version);
      if (reason === null) {
        return null;
      }
      const { id: eventId, legalEntityId } = event;
      await this.tickets.cancelAll({ eventId, legalEntityId }, this.clock.now());
      return eventFact(event, EVENT_FACTS.cancelled, { reason });
    });
  }
}
