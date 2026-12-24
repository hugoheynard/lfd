import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { SetupDesk } from "./setup-desk.js";

export class RestoreSeatingSetupCommand {
  constructor(
    readonly id: string,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Remet la mise en place au choix, si elle tient encore dans l'espace. Déjà fait, rien ne s'écrit. */
@CommandHandler(RestoreSeatingSetupCommand)
export class RestoreSeatingSetupHandler implements ICommandHandler<
  RestoreSeatingSetupCommand,
  void
> {
  constructor(private readonly desk: SetupDesk) {}

  execute(command: RestoreSeatingSetupCommand): Promise<void> {
    return this.desk.change(command, SEATING_FACTS.setupRestored, (setup, host) =>
      setup.restoreToService(command.version, host),
    );
  }
}
