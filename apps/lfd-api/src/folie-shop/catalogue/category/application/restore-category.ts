import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { CATEGORY_FACTS } from "../domain/category-facts.js";
import { CategoryLineage } from "../domain/ports/category-lineage.js";
import { CategoryTreeLock } from "../domain/ports/category-tree-lock.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import { requireCategory, requireParent, saveCategory, underTreeLock } from "./category-support.js";

export class RestoreCategoryCommand {
  constructor(readonly categoryId: string) {}
}

/**
 * Remet une catégorie archivée en service, à sa place. Son parent est lu et
 * apporté à l'agrégat, qui refuse s'il est archivé ou supprimé. Une catégorie
 * en service ne bouge pas. Le parent se lit sous le verrou de l'arbre.
 */
@CommandHandler(RestoreCategoryCommand)
export class RestoreCategoryHandler implements ICommandHandler<RestoreCategoryCommand, void> {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly lineage: CategoryLineage,
    private readonly lock: CategoryTreeLock,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RestoreCategoryCommand): Promise<void> {
    return underTreeLock(this.uow, this.lock, () => this.restore(command));
  }

  private async restore(command: RestoreCategoryCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.categoryId);
    if (!category.restore(await requireParent(this.lineage, category.parentId))) {
      return;
    }
    await saveCategory(
      { categories: this.categories, journal: this.journal, uow: this.uow },
      category,
      CATEGORY_FACTS.restored,
    );
  }
}
