import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { changeEvent, eventFact } from "./event-support.js";

export class SetEventFeaturedCommand {
  constructor(
    readonly id: string,
    readonly featured: boolean,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Met l'événement en avant, ou l'en retire : il prend la grande affiche de « La semaine »
 * (`tableau-de-bord.md`), devant de plus grandes soirées. Rejoué au même réglage, rien ne
 * s'écrit.
 */
@CommandHandler(SetEventFeaturedCommand)
export class SetEventFeaturedHandler implements ICommandHandler<SetEventFeaturedCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly clock: Clock,
  ) {}

  execute(command: SetEventFeaturedCommand): Promise<void> {
    const { featured } = command;
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      (event) =>
        event.setFeatured(featured, command.version)
          ? eventFact(event, EVENT_FACTS.featuredChanged, { featured })
          : null,
    );
  }
}
