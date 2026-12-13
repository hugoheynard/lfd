import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { COLOUR_FACTS } from "../domain/colour-facts.js";
import { ColourRepository } from "../domain/ports/colour.repository.js";
import { requireColour, saveColour } from "./colour-support.js";

export class RestoreColourCommand {
  constructor(readonly colourId: string) {}
}

/** Remet une couleur archivée en service. Une couleur en service ne bouge pas. */
@CommandHandler(RestoreColourCommand)
export class RestoreColourHandler implements ICommandHandler<RestoreColourCommand, void> {
  constructor(
    private readonly colours: ColourRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RestoreColourCommand): Promise<void> {
    const colour = await requireColour(this.colours, command.colourId);
    if (!colour.restore()) {
      return;
    }
    await saveColour(
      { colours: this.colours, journal: this.journal, uow: this.uow },
      colour,
      COLOUR_FACTS.restored,
    );
  }
}
