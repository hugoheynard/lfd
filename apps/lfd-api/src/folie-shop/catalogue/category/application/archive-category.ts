import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { CATEGORY_FACTS } from "../domain/category-facts.js";
import { CategoryContentsReader } from "../domain/ports/category-contents.js";
import { CategoryTreeLock } from "../domain/ports/category-tree-lock.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import { requireCategory, saveCategory, underTreeLock } from "./category-support.js";

export class ArchiveCategoryCommand {
  constructor(readonly categoryId: string) {}
}

/**
 * Archive la catégorie. Ce qu'elle contient encore de vivant est lu et
 * apporté à l'agrégat, qui refuse tant qu'une sous-catégorie est en service.
 * Archiver une catégorie archivée ne fait rien. Les contenus se lisent sous le
 * verrou de l'arbre : aucun enfant ne s'y range pendant ce temps.
 */
@CommandHandler(ArchiveCategoryCommand)
export class ArchiveCategoryHandler implements ICommandHandler<ArchiveCategoryCommand, void> {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly contents: CategoryContentsReader,
    private readonly lock: CategoryTreeLock,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ArchiveCategoryCommand): Promise<void> {
    return underTreeLock(this.uow, this.lock, () => this.archive(command));
  }

  private async archive(command: ArchiveCategoryCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.categoryId);
    if (!category.archive(await this.contents.contentsOf(category.id))) {
      return;
    }
    await saveCategory(
      { categories: this.categories, journal: this.journal, uow: this.uow },
      category,
      CATEGORY_FACTS.archived,
    );
  }
}
