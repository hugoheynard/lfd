import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { eventFact, moveEvent } from "./event-support.js";

export class ArchiveEventCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Range un brouillon qui ne servira pas ; un événement publié s'annule. */
@CommandHandler(ArchiveEventCommand)
export class ArchiveEventHandler implements ICommandHandler<ArchiveEventCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
  ) {}

  execute(command: ArchiveEventCommand): Promise<void> {
    return moveEvent({ desk: this.desk, events: this.events }, command, (event) =>
      event.archive(command.version) ? eventFact(event, EVENT_FACTS.archived) : null,
    );
  }
}
