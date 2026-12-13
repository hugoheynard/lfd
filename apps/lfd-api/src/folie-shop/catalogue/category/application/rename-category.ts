import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import { CATEGORY_FACTS } from "../domain/category-facts.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import { requireCategory, saveCategory } from "./category-support.js";

export class RenameCategoryCommand {
  constructor(
    readonly categoryId: string,
    readonly name: LocalizedInput,
  ) {}
}

/** Renomme la catégorie. Le même nom renvoyé ne s'écrit pas. */
@CommandHandler(RenameCategoryCommand)
export class RenameCategoryHandler implements ICommandHandler<RenameCategoryCommand, void> {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RenameCategoryCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.categoryId);
    const before = category.name.fr;
    if (!category.rename(command.name)) {
      return;
    }
    await saveCategory(
      { categories: this.categories, journal: this.journal, uow: this.uow },
      category,
      CATEGORY_FACTS.renamed,
      { from: before, to: category.name.fr },
    );
  }
}
