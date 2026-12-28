import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { changeEvent, eventFact } from "./event-support.js";

export class SetEventSoldOutCommand {
  constructor(
    readonly id: string,
    readonly soldOut: boolean,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Déclare l'événement complet, ou le rouvre. Le public ne prend plus rien, même s'il reste des
 * places ; l'équipe peut encore en offrir, et la revente entre clients s'ouvre comme pour un
 * plein. Rejoué au même réglage, rien ne s'écrit.
 */
@CommandHandler(SetEventSoldOutCommand)
export class SetEventSoldOutHandler implements ICommandHandler<SetEventSoldOutCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly clock: Clock,
  ) {}

  execute(command: SetEventSoldOutCommand): Promise<void> {
    const { soldOut } = command;
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      (event) =>
        event.setSoldOut(soldOut, command.version)
          ? eventFact(event, EVENT_FACTS.soldOutChanged, { soldOut })
          : null,
    );
  }
}
