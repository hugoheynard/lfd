import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../../shared/domain/localized-text.js";
import { COLOUR_FACTS } from "../domain/colour-facts.js";
import { ColourNameHolders } from "../domain/ports/colour-name-holders.js";
import { ColourRepository } from "../domain/ports/colour.repository.js";
import { assertNameFree, requireColour, saveColour } from "./colour-support.js";

export class RenameColourCommand {
  constructor(
    readonly colourId: string,
    readonly name: LocalizedInput,
  ) {}
}

/**
 * Renomme la couleur. Le nouveau nom ne doit être porté par aucune autre ; le
 * même nom renvoyé ne s'écrit pas.
 */
@CommandHandler(RenameColourCommand)
export class RenameColourHandler implements ICommandHandler<RenameColourCommand, void> {
  constructor(
    private readonly colours: ColourRepository,
    private readonly holders: ColourNameHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RenameColourCommand): Promise<void> {
    const colour = await requireColour(this.colours, command.colourId);
    const before = colour.name.fr;
    if (!colour.rename(command.name)) {
      return;
    }
    await assertNameFree(this.holders, colour);
    await saveColour(
      { colours: this.colours, journal: this.journal, uow: this.uow },
      colour,
      COLOUR_FACTS.renamed,
      { from: before, to: colour.name.fr },
    );
  }
}
