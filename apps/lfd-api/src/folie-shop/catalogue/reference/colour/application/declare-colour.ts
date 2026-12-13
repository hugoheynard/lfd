import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../../shared/domain/localized-text.js";
import { COLOUR_FACTS } from "../domain/colour-facts.js";
import { Colour } from "../domain/entities/colour.js";
import { ColourNameHolders } from "../domain/ports/colour-name-holders.js";
import { ColourRepository } from "../domain/ports/colour.repository.js";
import { assertNameFree, saveColour } from "./colour-support.js";

export interface DeclareColourPayload {
  readonly name: LocalizedInput;
  readonly hex: string;
}

export class DeclareColourCommand {
  constructor(readonly payload: DeclareColourPayload) {}
}

/**
 * Déclare une couleur, et rend son identifiant.
 *
 * Le nom est unique : rejouée, la même déclaration bute sur la couleur
 * qu'elle vient de créer (409) et n'écrit rien de plus.
 */
@CommandHandler(DeclareColourCommand)
export class DeclareColourHandler implements ICommandHandler<DeclareColourCommand, string> {
  constructor(
    private readonly colours: ColourRepository,
    private readonly holders: ColourNameHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
  ) {}

  async execute(command: DeclareColourCommand): Promise<string> {
    const colour = Colour.declare({ id: this.ids.next(), ...command.payload });
    await assertNameFree(this.holders, colour);
    await saveColour(
      { colours: this.colours, journal: this.journal, uow: this.uow },
      colour,
      COLOUR_FACTS.declared,
      { value: colour.hex },
    );
    return colour.id;
  }
}
