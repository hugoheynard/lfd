import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { CATEGORY_FACTS } from "../domain/category-facts.js";
import { CategoryLineage } from "../domain/ports/category-lineage.js";
import { CategoryTreeLock } from "../domain/ports/category-tree-lock.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import { requireCategory, requireParent, saveCategory, underTreeLock } from "./category-support.js";

export class MoveCategoryCommand {
  constructor(
    readonly categoryId: string,
    /** `null` : à la racine. */
    readonly parentId: string | null,
  ) {}
}

/**
 * Range la catégorie sous un autre parent, ou à la racine. Le nouveau parent
 * est lu avec la chaîne de ses ancêtres : l'agrégat refuse une boucle et un
 * parent qui n'est pas en service. Le même parent renvoyé ne s'écrit pas.
 * Tout se lit sous le verrou de l'arbre (`CategoryTreeLock`).
 */
@CommandHandler(MoveCategoryCommand)
export class MoveCategoryHandler implements ICommandHandler<MoveCategoryCommand, void> {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly lineage: CategoryLineage,
    private readonly lock: CategoryTreeLock,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: MoveCategoryCommand): Promise<void> {
    return underTreeLock(this.uow, this.lock, () => this.move(command));
  }

  private async move(command: MoveCategoryCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.categoryId);
    const before = category.parentId;
    const parent = await requireParent(this.lineage, command.parentId);
    if (!category.move(parent)) {
      return;
    }
    const previous = before === null ? null : await this.lineage.parentOf(before);
    await saveCategory(
      { categories: this.categories, journal: this.journal, uow: this.uow },
      category,
      CATEGORY_FACTS.moved,
      { from: previous?.name ?? null, to: parent?.name ?? null },
    );
  }
}
