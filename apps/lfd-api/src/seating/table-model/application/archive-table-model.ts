import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../platform/time/clock.js";
import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { TableModelDesk } from "./table-model-desk.js";

export class ArchiveSeatingTableModelCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Retire le modèle du choix, sans rien effacer. Déjà fait, rien ne s'écrit. */
@CommandHandler(ArchiveSeatingTableModelCommand)
export class ArchiveSeatingTableModelHandler implements ICommandHandler<
  ArchiveSeatingTableModelCommand,
  void
> {
  constructor(
    private readonly desk: TableModelDesk,
    private readonly clock: Clock,
  ) {}

  execute(command: ArchiveSeatingTableModelCommand): Promise<void> {
    return this.desk.change(command, SEATING_FACTS.tableModelArchived, (model) =>
      model.archive(this.clock.now(), command.version),
    );
  }
}
