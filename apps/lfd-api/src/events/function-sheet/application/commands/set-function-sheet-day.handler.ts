import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventNotFoundError } from "../../../event/domain/errors/event-errors.js";
import { EventRepository } from "../../../event/domain/ports/event.repository.js";
import { EventDate } from "../../../event/domain/value-objects/event-date.js";
import { SetFunctionSheetDayCommand } from "./set-function-sheet-day.command.js";

/**
 * **Changer le jour d'une fiche en vigueur** : elle sort avec le dossier de ce
 * jour au tirage suivant.
 *
 * @sans-journal le bloc des événements n'a pas de journal : le jour se relit
 * sur la fiche (`service_day`).
 */
@CommandHandler(SetFunctionSheetDayCommand)
export class SetFunctionSheetDayHandler implements ICommandHandler<
  SetFunctionSheetDayCommand,
  void
> {
  constructor(
    private readonly events: EventRepository,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetFunctionSheetDayCommand): Promise<void> {
    const day = EventDate.fromString(command.day);
    await this.uow.run(async () => {
      const event = await this.events.load(command.eventId);
      if (event === null) {
        throw new EventNotFoundError(command.eventId);
      }
      event.setSheetDay(command.sheetId, day, this.clock.now());
      await this.events.save(event);
    });
  }
}
