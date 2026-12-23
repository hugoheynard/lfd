import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { TableModelDesk } from "./table-model-desk.js";

export class RestoreSeatingTableModelCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Remet le modèle au choix. Déjà fait, rien ne s'écrit. */
@CommandHandler(RestoreSeatingTableModelCommand)
export class RestoreSeatingTableModelHandler implements ICommandHandler<
  RestoreSeatingTableModelCommand,
  void
> {
  constructor(private readonly desk: TableModelDesk) {}

  execute(command: RestoreSeatingTableModelCommand): Promise<void> {
    return this.desk.change(command, SEATING_FACTS.tableModelRestored, (model) =>
      model.restoreToService(command.version),
    );
  }
}
