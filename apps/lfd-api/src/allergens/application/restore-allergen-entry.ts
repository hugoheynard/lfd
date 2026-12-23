import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../platform/database/unit-of-work.js";
import { ALLERGEN_EVENTS, AllergensJournal } from "../journal/allergens-journal.js";
import { AllergenCategoryRepository } from "../domain/ports/allergen-category.repository.js";
import { AllergenEntryRepository } from "../domain/ports/allergen-entry.repository.js";
import { requireEntry, requireLivingCategory } from "./allergen-support.js";
import { AllergenListFollower } from "../channels/followers/allergen-list-follower.js";

export class RestoreAllergenEntryCommand {
  constructor(readonly id: string) {}
}

/**
 * Remet un allergène maison à ce qu'on propose.
 *
 * La catégorie d'accueil doit être **encore au référentiel** : une entrée
 * restaurée sous une famille archivée serait offerte à la saisie sans que
 * l'écran, qui range par catégorie, puisse la montrer. C'est la garde miroir de
 * celle de la création, et elle vaut ici parce que la famille a pu être
 * archivée entre-temps.
 */
@CommandHandler(RestoreAllergenEntryCommand)
export class RestoreAllergenEntryHandler implements ICommandHandler<
  RestoreAllergenEntryCommand,
  void
> {
  constructor(
    private readonly entries: AllergenEntryRepository,
    private readonly categories: AllergenCategoryRepository,
    private readonly journal: AllergensJournal,
    private readonly uow: UnitOfWork,
    private readonly follower: AllergenListFollower,
  ) {}

  async execute(command: RestoreAllergenEntryCommand): Promise<void> {
    const entry = await requireEntry(this.entries, command.id);
    await requireLivingCategory(this.categories, entry.categoryId);
    // Rejouer le geste ne change rien : ni fait au journal, ni réémission du
    // catalogue entier.
    if (!entry.restore()) {
      return;
    }
    const restored = entry.snapshot();

    await this.uow.run(async () => {
      const ticket = await this.journal.trace({
        type: ALLERGEN_EVENTS.allergenEntryRestored,
        subjectType: "allergen_entry",
        subjectId: restored.id,
        payload: { subjectLabel: restored.name.fr, code: restored.code, name: restored.name },
      });
      await this.entries.save(entry, ticket);
    });
    await this.follower.listChanged();
  }
}
