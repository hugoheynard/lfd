import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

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

/** Annule pour de bon. Le numéro et l'adresse restent à l'événement. */
@CommandHandler(CancelEventCommand)
export class CancelEventHandler implements ICommandHandler<CancelEventCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
  ) {}

  execute(command: CancelEventCommand): Promise<void> {
    return moveEvent({ desk: this.desk, events: this.events }, command, (event) => {
      const reason = event.cancel(command.reason, command.version);
      return reason === null ? null : eventFact(event, EVENT_FACTS.cancelled, { reason });
    });
  }
}
