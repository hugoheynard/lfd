import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { TakenSeats } from "../../../ticketing/channels/index.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { eventFact, moveEvent } from "./event-support.js";

export class WithdrawEventCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Repasse en brouillon, pour corriger ce qui ne change pas en ligne. Les places
 * prises se lisent sous le verrou de l'événement : une inscription qui le
 * prend en partage passe avant ou après, jamais pendant.
 */
@CommandHandler(WithdrawEventCommand)
export class WithdrawEventHandler implements ICommandHandler<WithdrawEventCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly taken: TakenSeats,
  ) {}

  execute(command: WithdrawEventCommand): Promise<void> {
    return moveEvent({ desk: this.desk, events: this.events }, command, async (event) => {
      const inUse = await this.taken.of([event.id], [event.legalEntityId]);
      return event.withdraw(command.version, inUse)
        ? eventFact(event, EVENT_FACTS.withdrawn)
        : null;
    });
  }
}
