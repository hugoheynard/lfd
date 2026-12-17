import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { eventFact, moveEvent } from "./event-support.js";
import { PublicationChecks } from "./publication-checks.js";

export class ResumeEventCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Remet en ligne un événement suspendu, aux mêmes conditions que publier. */
@CommandHandler(ResumeEventCommand)
export class ResumeEventHandler implements ICommandHandler<ResumeEventCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly checks: PublicationChecks,
  ) {}

  async execute(command: ResumeEventCommand): Promise<void> {
    const scope = await this.desk.scopeOf(command.staffUserId);
    await moveEvent({ desk: this.desk, events: this.events }, command, async (event) => {
      const conditionsOf = await this.checks.for([event], scope);
      return event.resume(conditionsOf(event), command.version)
        ? eventFact(event, EVENT_FACTS.resumed)
        : null;
    });
  }
}
