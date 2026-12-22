import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../platform/database/unit-of-work.js";
import { ALLERGEN_EVENTS, AllergensJournal } from "../journal/allergens-journal.js";
import { AllergenCategoryRepository } from "../domain/ports/allergen-category.repository.js";
import { requireCategory } from "./allergen-support.js";
import { AllergenListFollower } from "../channels/followers/allergen-list-follower.js";

export class RestoreAllergenCategoryCommand {
  constructor(readonly id: string) {}
}

/**
 * Remet une catégorie maison au référentiel.
 *
 * Rien à vérifier du côté des entrées : une catégorie restaurée ne rend
 * personne visible d'office — ses allergènes archivés le restent, et se
 * restaurent un par un.
 */
@CommandHandler(RestoreAllergenCategoryCommand)
export class RestoreAllergenCategoryHandler implements ICommandHandler<
  RestoreAllergenCategoryCommand,
  void
> {
  constructor(
    private readonly categories: AllergenCategoryRepository,
    private readonly journal: AllergensJournal,
    private readonly uow: UnitOfWork,
    private readonly follower: AllergenListFollower,
  ) {}

  async execute(command: RestoreAllergenCategoryCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.id);
    // Rejouer le geste ne change rien : ni fait au journal, ni réémission du
    // catalogue entier.
    if (!category.restore()) {
      return;
    }
    const restored = category.snapshot();

    await this.uow.run(async () => {
      const ticket = await this.journal.trace({
        type: ALLERGEN_EVENTS.allergenCategoryRestored,
        subjectType: "allergen_category",
        subjectId: restored.id,
        payload: { subjectLabel: restored.name.fr, key: restored.key, name: restored.name },
      });
      await this.categories.save(category, ticket);
    });
    await this.follower.listChanged();
  }
}
