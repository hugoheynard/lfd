import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { CategoryNamesReader } from "../../../../catalogue/channels/index.js";
import { inscribe, requireSeason } from "../../season/application/season-support.js";
import { SeasonRepository } from "../../season/domain/ports/season.repository.js";
import { SEASON_FACTS } from "../../season/domain/season-facts.js";
import { BudgetCategoryUnknownError } from "../domain/errors/budget-errors.js";
import { OpenToBuyRepository } from "../domain/ports/open-to-buy.repository.js";

export class SetSeasonBudgetCommand {
  constructor(
    readonly seasonId: string,
    readonly categoryId: string,
    /** En centimes d'euro de coût ; `null` : plus de budget. */
    readonly budgetCents: number | null,
  ) {}
}

/** Pose, corrige ou retire le budget d'achat d'une catégorie ; le journal ne dit pas combien. */
@CommandHandler(SetSeasonBudgetCommand)
export class SetSeasonBudgetHandler implements ICommandHandler<SetSeasonBudgetCommand, void> {
  constructor(
    private readonly seasons: SeasonRepository,
    private readonly budgets: OpenToBuyRepository,
    private readonly categories: CategoryNamesReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ seasonId, categoryId, budgetCents }: SetSeasonBudgetCommand): Promise<void> {
    const name = (await this.categories.namesOf([categoryId])).get(categoryId);
    // Un budget se retire même quand sa catégorie n'est plus au catalogue.
    if (name === undefined && budgetCents !== null) {
      throw new BudgetCategoryUnknownError(categoryId);
    }
    await this.uow.run(async () => {
      const season = await requireSeason(this.seasons, seasonId);
      const openToBuy = await this.budgets.load(seasonId);
      if (!openToBuy.setBudget(season, categoryId, budgetCents)) {
        return;
      }
      await this.budgets.save(openToBuy);
      const type = budgetCents === null ? SEASON_FACTS.budgetWithdrawn : SEASON_FACTS.budgetSet;
      await inscribe(this.journal, season, type, { categoryId, category: name?.fr ?? categoryId });
    });
  }
}
