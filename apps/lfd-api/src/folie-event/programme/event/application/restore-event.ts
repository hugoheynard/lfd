import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { eventFact, moveEvent } from "./event-support.js";

export class RestoreEventCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Rend un événement archivé à ses brouillons, tel qu'il était. */
@CommandHandler(RestoreEventCommand)
export class RestoreEventHandler implements ICommandHandler<RestoreEventCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
  ) {}

  execute(command: RestoreEventCommand): Promise<void> {
    return moveEvent({ desk: this.desk, events: this.events }, command, (event) =>
      event.restore(command.version) ? eventFact(event, EVENT_FACTS.restored) : null,
    );
  }
}
