import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../../platform/journal/journal.js";
import { COLOUR_SUBJECT } from "../domain/colour-facts.js";
import type { Colour } from "../domain/entities/colour.js";
import { ColourNotFoundError } from "../domain/errors/colour-errors.js";
import type { ColourNameHolders } from "../domain/ports/colour-name-holders.js";
import type { ColourRepository } from "../domain/ports/colour.repository.js";
import { assertColourNameFree } from "../domain/services/colour-name.js";

/** La couleur, ou 404 — une couleur supprimée n'existe plus pour aucun geste. */
export async function requireColour(colours: ColourRepository, id: string): Promise<Colour> {
  const colour = await colours.load(id);
  if (colour === null || colour.status === "deleted") {
    throw new ColourNotFoundError(id);
  }
  return colour;
}

/**
 * Refuse le nom de la couleur s'il est porté par une autre — le refus lisible,
 * avant l'écriture. La contrainte de la base reste le dernier mot pour deux
 * saisies simultanées.
 */
export async function assertNameFree(holders: ColourNameHolders, colour: Colour): Promise<void> {
  const key = colour.nameKey;
  if (key !== null) {
    assertColourNameFree(colour.name, await holders.holderOf(key), colour.id);
  }
}

/** Les ports qu'un geste de la couleur traverse pour écrire. */
export interface ColourWriting {
  readonly colours: ColourRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/**
 * Enregistre la couleur et inscrit son fait **dans la même transaction** : une
 * panne du journal annule le geste (`plan-catalogue.md`, § 6.1).
 */
export async function saveColour(
  writing: ColourWriting,
  colour: Colour,
  type: JournalFactType,
  details: Record<string, unknown> = {},
): Promise<void> {
  await writing.uow.run(async () => {
    await writing.colours.save(colour);
    await writing.journal.append({
      type,
      subjectType: COLOUR_SUBJECT,
      subjectId: colour.id,
      payload: { subjectLabel: colour.name.fr, ...details },
    });
  });
}
