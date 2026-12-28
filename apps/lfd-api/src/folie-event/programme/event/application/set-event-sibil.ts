import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { changeEvent, eventFact } from "./event-support.js";

export class SetEventSibilCommand {
  constructor(
    readonly id: string,
    readonly reportsToSibil: boolean,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Dit si l'événement relève de SIBIL, la déclaration trimestrielle de
 * billetterie au ministère de la Culture (`plan-e5.md`, § 12.2 q14) : seuls
 * les spectacles d'un entrepreneur sous licence y entrent, et c'est l'équipe
 * qui le sait. Rejoué au même réglage, rien ne s'écrit.
 */
@CommandHandler(SetEventSibilCommand)
export class SetEventSibilHandler implements ICommandHandler<SetEventSibilCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly clock: Clock,
  ) {}

  execute(command: SetEventSibilCommand): Promise<void> {
    const { reportsToSibil } = command;
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      (event) =>
        event.setReportsToSibil(reportsToSibil, command.version)
          ? eventFact(event, EVENT_FACTS.sibilChanged, { reportsToSibil })
          : null,
    );
  }
}
