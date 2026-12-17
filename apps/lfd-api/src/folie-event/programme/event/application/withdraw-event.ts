import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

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

/** Repasse en brouillon, pour corriger ce qui ne change pas en ligne. */
@CommandHandler(WithdrawEventCommand)
export class WithdrawEventHandler implements ICommandHandler<WithdrawEventCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
  ) {}

  execute(command: WithdrawEventCommand): Promise<void> {
    return moveEvent({ desk: this.desk, events: this.events }, command, (event) =>
      event.withdraw(command.version) ? eventFact(event, EVENT_FACTS.withdrawn) : null,
    );
  }
}
