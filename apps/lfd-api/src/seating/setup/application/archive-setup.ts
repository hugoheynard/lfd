import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../platform/time/clock.js";
import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { SetupDesk } from "./setup-desk.js";

export class ArchiveSeatingSetupCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Retire la mise en place du choix, sans rien effacer. Déjà fait, rien ne s'écrit. */
@CommandHandler(ArchiveSeatingSetupCommand)
export class ArchiveSeatingSetupHandler implements ICommandHandler<
  ArchiveSeatingSetupCommand,
  void
> {
  constructor(
    private readonly desk: SetupDesk,
    private readonly clock: Clock,
  ) {}

  execute(command: ArchiveSeatingSetupCommand): Promise<void> {
    return this.desk.change(command, SEATING_FACTS.setupArchived, (setup) =>
      setup.archive(this.clock.now(), command.version),
    );
  }
}
