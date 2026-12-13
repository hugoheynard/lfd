import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { CATEGORY_FACTS } from "../domain/category-facts.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import { requireCategory, saveCategory } from "./category-support.js";

export class SetCategoryRankCommand {
  constructor(
    readonly categoryId: string,
    readonly rank: number,
  ) {}
}

/**
 * Pose le rang de la catégorie parmi ses sœurs. Aucune liste n'est tenue par
 * le parent : le menu range par rang, puis par nom (`plan-catalogue.md`, § 5.3).
 */
@CommandHandler(SetCategoryRankCommand)
export class SetCategoryRankHandler implements ICommandHandler<SetCategoryRankCommand, void> {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetCategoryRankCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.categoryId);
    const before = category.rank;
    if (!category.setRank(command.rank)) {
      return;
    }
    await saveCategory(
      { categories: this.categories, journal: this.journal, uow: this.uow },
      category,
      CATEGORY_FACTS.rankChanged,
      { from: before, to: category.rank },
    );
  }
}
