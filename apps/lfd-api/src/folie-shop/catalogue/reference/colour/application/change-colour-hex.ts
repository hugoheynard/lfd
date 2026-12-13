import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { COLOUR_FACTS } from "../domain/colour-facts.js";
import { ColourRepository } from "../domain/ports/colour.repository.js";
import { requireColour, saveColour } from "./colour-support.js";

export class ChangeColourHexCommand {
  constructor(
    readonly colourId: string,
    readonly hex: string,
  ) {}
}

/** Change la pastille de la couleur. La même pastille renvoyée ne s'écrit pas. */
@CommandHandler(ChangeColourHexCommand)
export class ChangeColourHexHandler implements ICommandHandler<ChangeColourHexCommand, void> {
  constructor(
    private readonly colours: ColourRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ChangeColourHexCommand): Promise<void> {
    const colour = await requireColour(this.colours, command.colourId);
    const before = colour.hex;
    if (!colour.changeHex(command.hex)) {
      return;
    }
    await saveColour(
      { colours: this.colours, journal: this.journal, uow: this.uow },
      colour,
      COLOUR_FACTS.hexChanged,
      { from: before, to: colour.hex },
    );
  }
}
