import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { CATEGORY_FACTS } from "../domain/category-facts.js";
import { CategoryTreeLock } from "../domain/ports/category-tree-lock.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import { requireCategory, saveCategory, underTreeLock } from "./category-support.js";

export class DeleteCategoryCommand {
  constructor(readonly categoryId: string) {}
}

/**
 * Supprime une catégorie **archivée** : elle sort de tous les écrans, la ligne
 * reste en base, le journal garde son nom, et ses adresses ne sont jamais
 * reprises par une autre. Sous le verrou de l'arbre : un enfant ne se
 * restaure pas sous elle pendant qu'elle disparaît.
 */
@CommandHandler(DeleteCategoryCommand)
export class DeleteCategoryHandler implements ICommandHandler<DeleteCategoryCommand, void> {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly lock: CategoryTreeLock,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: DeleteCategoryCommand): Promise<void> {
    return underTreeLock(this.uow, this.lock, () => this.remove(command));
  }

  private async remove(command: DeleteCategoryCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.categoryId);
    category.delete();
    await saveCategory(
      { categories: this.categories, journal: this.journal, uow: this.uow },
      category,
      CATEGORY_FACTS.deleted,
    );
  }
}
