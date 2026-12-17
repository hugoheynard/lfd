import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { SessionInput } from "../domain/entities/session-list.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { changeEvent, eventFact } from "./event-support.js";

export class SetEventSessionsCommand {
  constructor(
    readonly id: string,
    readonly lines: readonly SessionInput[],
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Enregistre toute la liste des séances ; celle qui n'y est plus est archivée. */
@CommandHandler(SetEventSessionsCommand)
export class SetEventSessionsHandler implements ICommandHandler<SetEventSessionsCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  execute(command: SetEventSessionsCommand): Promise<void> {
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      (event) => {
        const changes = event.setSessions(command.lines, () => this.ids.next(), command.version);
        return changes === null
          ? null
          : eventFact(event, EVENT_FACTS.sessionsChanged, { ...changes });
      },
    );
  }
}
