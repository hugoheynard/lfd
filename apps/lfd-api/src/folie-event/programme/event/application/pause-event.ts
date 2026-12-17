import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { eventFact, moveEvent } from "./event-support.js";

export class PauseEventCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Suspend un événement publié, sans l'annuler. */
@CommandHandler(PauseEventCommand)
export class PauseEventHandler implements ICommandHandler<PauseEventCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
  ) {}

  execute(command: PauseEventCommand): Promise<void> {
    return moveEvent({ desk: this.desk, events: this.events }, command, (event) =>
      event.pause(command.version) ? eventFact(event, EVENT_FACTS.paused) : null,
    );
  }
}
