import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { COLOUR_FACTS } from "../domain/colour-facts.js";
import { ColourRepository } from "../domain/ports/colour.repository.js";
import { requireColour, saveColour } from "./colour-support.js";

export class DeleteColourCommand {
  constructor(readonly colourId: string) {}
}

/**
 * Supprime une couleur **archivée** : elle sort de tous les écrans, la ligne
 * reste en base, le journal garde son nom, et ce nom redevient libre.
 */
@CommandHandler(DeleteColourCommand)
export class DeleteColourHandler implements ICommandHandler<DeleteColourCommand, void> {
  constructor(
    private readonly colours: ColourRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: DeleteColourCommand): Promise<void> {
    const colour = await requireColour(this.colours, command.colourId);
    colour.delete();
    await saveColour(
      { colours: this.colours, journal: this.journal, uow: this.uow },
      colour,
      COLOUR_FACTS.deleted,
    );
  }
}
