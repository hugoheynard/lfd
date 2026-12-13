import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import { CATEGORY_FACTS } from "../domain/category-facts.js";
import { CategoryRepository } from "../domain/ports/category.repository.js";
import { requireCategory, saveCategory } from "./category-support.js";

export class SetCategorySeoCommand {
  constructor(
    readonly categoryId: string,
    readonly title: LocalizedInput | null,
    readonly description: LocalizedInput | null,
  ) {}
}

/** Pose le titre et la description de la page pour les moteurs de recherche. */
@CommandHandler(SetCategorySeoCommand)
export class SetCategorySeoHandler implements ICommandHandler<SetCategorySeoCommand, void> {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetCategorySeoCommand): Promise<void> {
    const category = await requireCategory(this.categories, command.categoryId);
    if (!category.setSeo(command.title, command.description)) {
      return;
    }
    await saveCategory(
      { categories: this.categories, journal: this.journal, uow: this.uow },
      category,
      CATEGORY_FACTS.seoChanged,
    );
  }
}
