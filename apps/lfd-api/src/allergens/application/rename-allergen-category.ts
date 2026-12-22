import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";
import type { LocalizedText } from "@lfd/pim-contracts";

import { UnitOfWork } from "../../platform/database/unit-of-work.js";
import { ALLERGEN_EVENTS, AllergensJournal } from "../journal/allergens-journal.js";
import { AllergenCategoryRepository } from "../domain/ports/allergen-category.repository.js";
import { requireCategory } from "./allergen-support.js";
import { AllergenListFollower } from "../channels/followers/allergen-list-follower.js";

export class RenameAllergenCategoryCommand {
  constructor(
    readonly id: string,
    readonly name: LocalizedText,
  ) {}
}

/**
 * Renomme une catégorie maison — le seul geste d'édition d'une catégorie.
 *
 * La clé n'y figure pas (c'est une identité) et `incoCategory` non plus : une
 * catégorie ne devient pas réglementaire par un `PUT`. Le refus sur une
 * catégorie officielle vient de l'agrégat, pas d'ici : son libellé EST la
 * mention d'étiquette.
 */
@CommandHandler(RenameAllergenCategoryCommand)
export class RenameAllergenCategoryHandler implements ICommandHandler<
  RenameAllergenCategoryCommand,
  void
> {
  constructor(
    private readonly categories: AllergenCategoryRepository,
    private readonly journal: AllergensJournal,
    private readonly uow: UnitOfWork,
    private readonly follower: AllergenListFollower,
  ) {}

  async execute(command: RenameAllergenCategoryCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.id);
    // Le libellé d'AVANT est lu avant la révision : après, l'agrégat ne s'en
    // souvient plus, et un journal qui ne dit pas d'où l'on vient ne sert à rien.
    const before = category.snapshot().name;
    // Rejouer le geste ne change rien : ni fait au journal, ni réémission du
    // catalogue entier.
    if (!category.rename(command.name)) {
      return;
    }
    const after = category.snapshot();

    await this.uow.run(async () => {
      const ticket = await this.journal.trace({
        type: ALLERGEN_EVENTS.allergenCategoryRenamed,
        subjectType: "allergen_category",
        subjectId: after.id,
        payload: { subjectLabel: after.name.fr, key: after.key, from: before, to: after.name },
      });
      await this.categories.save(category, ticket);
    });
    await this.follower.listChanged();
  }
}
