import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { CATEGORY_FACTS } from "../domain/category-facts.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import type { CategoryTemplateInput } from "../domain/value-objects/category-template.js";
import { requireCategory, saveCategory } from "./category-support.js";

export class ChangeCategoryTemplateCommand {
  constructor(
    readonly categoryId: string,
    readonly template: CategoryTemplateInput,
  ) {}
}

/**
 * Change le gabarit de la catégorie. Rien n'est dépublié : le gabarit
 * s'applique à la prochaine publication (`plan-catalogue.md`, § 5.3). Un
 * produit en ligne reste modifiable : la garde de publication ne refuse que
 * ce qu'un geste casse, jamais un manque que le nouveau gabarit fait
 * apparaître (`brokenGaps`). Le même gabarit renvoyé ne s'écrit pas.
 */
@CommandHandler(ChangeCategoryTemplateCommand)
export class ChangeCategoryTemplateHandler implements ICommandHandler<
  ChangeCategoryTemplateCommand,
  void
> {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ChangeCategoryTemplateCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.categoryId);
    if (!category.changeTemplate(command.template)) {
      return;
    }
    await saveCategory(
      { categories: this.categories, journal: this.journal, uow: this.uow },
      category,
      CATEGORY_FACTS.templateChanged,
    );
  }
}
