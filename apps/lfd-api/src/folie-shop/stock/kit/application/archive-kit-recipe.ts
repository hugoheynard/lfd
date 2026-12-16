import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { KitRecipeNotFoundError } from "../domain/errors/kit-errors.js";
import { KIT_FACTS, KIT_RECIPE_SUBJECT } from "../domain/kit-facts.js";
import { KitRecipeRepository } from "../domain/ports/kit-recipe.repository.js";

export class ArchiveKitRecipeCommand {
  constructor(readonly recipeId: string) {}
}

/**
 * Archive une recette (`plan-stock.md`, § 7.5) : plus rien ne s'assemble avec
 * elle, et un kit virtuel redevient un article ordinaire, sans stock. Les
 * kits déjà faits restent, se vendent et se désassemblent ; les réservations
 * déjà posées portent sur les composants, et tiennent.
 */
@CommandHandler(ArchiveKitRecipeCommand)
export class ArchiveKitRecipeHandler implements ICommandHandler<ArchiveKitRecipeCommand, void> {
  constructor(
    private readonly recipes: KitRecipeRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ recipeId }: ArchiveKitRecipeCommand): Promise<void> {
    await this.uow.run(async () => {
      const recipe = await this.recipes.load(recipeId);
      if (recipe === null) {
        throw new KitRecipeNotFoundError(recipeId);
      }
      if (!recipe.archive(this.clock.now())) {
        return;
      }
      await this.recipes.save(recipe);
      await this.journal.append({
        type: KIT_FACTS.recipeArchived,
        subjectType: KIT_RECIPE_SUBJECT,
        subjectId: recipe.id,
        payload: { subjectLabel: recipe.kitSku },
      });
    });
  }
}
