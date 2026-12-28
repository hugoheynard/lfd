import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import type { TableModelDescription } from "../domain/entities/table-model.js";
import { TableModelDesk } from "./table-model-desk.js";

export class CorrectSeatingTableModelCommand {
  constructor(
    readonly id: string,
    readonly description: TableModelDescription,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Corrige le modèle ; identique, rien ne s'écrit. Les tables déjà posées ne bougent pas. */
@CommandHandler(CorrectSeatingTableModelCommand)
export class CorrectSeatingTableModelHandler implements ICommandHandler<
  CorrectSeatingTableModelCommand,
  void
> {
  constructor(private readonly desk: TableModelDesk) {}

  execute(command: CorrectSeatingTableModelCommand): Promise<void> {
    return this.desk.change(command, SEATING_FACTS.tableModelCorrected, (model) =>
      model.correct(command.description, command.version),
    );
  }
}
