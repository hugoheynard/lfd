import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TakenSeats } from "../../../ticketing/channels/index.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { TicketTypeInput } from "../domain/entities/ticket-type-list.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { changeEvent, eventFact } from "./event-support.js";

export class SetEventTicketTypesCommand {
  constructor(
    readonly id: string,
    readonly lines: readonly TicketTypeInput[],
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Enregistre tous les tarifs, dans l'ordre de la page ; celui qui n'y est plus est archivé. */
@CommandHandler(SetEventTicketTypesCommand)
export class SetEventTicketTypesHandler implements ICommandHandler<
  SetEventTicketTypesCommand,
  void
> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly taken: TakenSeats,
  ) {}

  execute(command: SetEventTicketTypesCommand): Promise<void> {
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      async (event) => {
        // Sous le verrou de l'événement : rien ne se prend pendant que la liste change.
        const inUse = await this.taken.of([event.id], [event.legalEntityId]);
        const next = () => this.ids.next();
        const changes = event.setTicketTypes(command.lines, next, command.version, inUse);
        return changes === null
          ? null
          : eventFact(event, EVENT_FACTS.ticketTypesChanged, { ...changes });
      },
    );
  }
}
