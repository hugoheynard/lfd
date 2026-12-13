import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { COLOUR_FACTS } from "../domain/colour-facts.js";
import { ColourRepository } from "../domain/ports/colour.repository.js";
import { requireColour, saveColour } from "./colour-support.js";

export class ArchiveColourCommand {
  constructor(readonly colourId: string) {}
}

/**
 * Archive la couleur : plus proposée, les déclinaisons existantes la gardent,
 * et son nom reste pris. Archiver une couleur archivée ne fait rien.
 */
@CommandHandler(ArchiveColourCommand)
export class ArchiveColourHandler implements ICommandHandler<ArchiveColourCommand, void> {
  constructor(
    private readonly colours: ColourRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveColourCommand): Promise<void> {
    const colour = await requireColour(this.colours, command.colourId);
    if (!colour.archive()) {
      return;
    }
    await saveColour(
      { colours: this.colours, journal: this.journal, uow: this.uow },
      colour,
      COLOUR_FACTS.archived,
    );
  }
}
