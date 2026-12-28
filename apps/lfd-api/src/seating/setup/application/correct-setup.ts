import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import type { SetupDrawing } from "../domain/entities/seating-setup.js";
import { SetupDesk } from "./setup-desk.js";

export class CorrectSeatingSetupCommand {
  constructor(
    readonly id: string,
    readonly drawing: SetupDrawing,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/** Enregistre la mise en place entière ; identique, rien ne s'écrit. Aucun plan ouvert ne bouge. */
@CommandHandler(CorrectSeatingSetupCommand)
export class CorrectSeatingSetupHandler implements ICommandHandler<
  CorrectSeatingSetupCommand,
  void
> {
  constructor(private readonly desk: SetupDesk) {}

  execute(command: CorrectSeatingSetupCommand): Promise<void> {
    return this.desk.change(command, SEATING_FACTS.setupCorrected, (setup, host) =>
      setup.correct(command.drawing, command.version, host),
    );
  }
}
