import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { CATEGORY_FACTS } from "../domain/category-facts.js";
import { CategorySlugHolders } from "../domain/ports/category-slug-holders.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import { assertSlugFree, requireCategory, saveCategory } from "./category-support.js";

export class ChangeCategorySlugCommand {
  constructor(
    readonly categoryId: string,
    readonly slug: string,
  ) {}
}

/**
 * Change l'adresse de la page de la catégorie. L'ancienne reste à elle et
 * redirige (`plan-catalogue.md`, § 5.9) ; une adresse tenue ou tenue jadis
 * par une autre catégorie, même supprimée, est refusée.
 */
@CommandHandler(ChangeCategorySlugCommand)
export class ChangeCategorySlugHandler implements ICommandHandler<ChangeCategorySlugCommand, void> {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly slugs: CategorySlugHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ChangeCategorySlugCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.categoryId);
    const before = category.slug;
    if (!category.changeSlug(command.slug)) {
      return;
    }
    await assertSlugFree(this.slugs, category);
    await saveCategory(
      { categories: this.categories, journal: this.journal, uow: this.uow },
      category,
      CATEGORY_FACTS.slugChanged,
      { from: before, to: category.slug },
    );
  }
}
