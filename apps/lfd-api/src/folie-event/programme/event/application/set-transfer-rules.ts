import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import type { TransferRules } from "../domain/value-objects/transfer-rules.js";
import { changeEvent, eventFact } from "./event-support.js";

export class SetTransferRulesCommand {
  constructor(
    readonly id: string,
    readonly rules: TransferRules,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Règle quels billets d'un événement se cèdent à quelqu'un d'autre
 * (`plan-e6.md`, § 5). Rejoué aux mêmes règles, rien ne s'écrit.
 */
@CommandHandler(SetTransferRulesCommand)
export class SetTransferRulesHandler implements ICommandHandler<SetTransferRulesCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly clock: Clock,
  ) {}

  execute(command: SetTransferRulesCommand): Promise<void> {
    const { transferAllowed, transferInvitations } = command.rules;
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      (event) =>
        event.setTransferRules(command.rules, command.version)
          ? eventFact(event, EVENT_FACTS.transferChanged, { transferAllowed, transferInvitations })
          : null,
    );
  }
}
