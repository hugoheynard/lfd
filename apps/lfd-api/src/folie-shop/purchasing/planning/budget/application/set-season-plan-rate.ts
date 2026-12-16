import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { inscribe, requireSeason } from "../../season/application/season-support.js";
import { SeasonRepository } from "../../season/domain/ports/season.repository.js";
import { SEASON_FACTS } from "../../season/domain/season-facts.js";
import { CurrencyCode } from "../../../shared/domain/currency-code.js";
import { OpenToBuyRepository } from "../domain/ports/open-to-buy.repository.js";

export class SetSeasonPlanRateCommand {
  constructor(
    readonly seasonId: string,
    readonly currencyCode: string,
    /** Combien d'unités de la devise valent un euro ; `null` : plus de taux. */
    readonly perEuro: string | null,
  ) {}
}

/**
 * Pose, corrige ou retire le taux de plan d'une devise (`plan-stock.md`,
 * § 10.3 bis). Il convertit tout l'engagé de la saison, commandes déjà passées
 * comprises ; le reçu garde le sien.
 */
@CommandHandler(SetSeasonPlanRateCommand)
export class SetSeasonPlanRateHandler implements ICommandHandler<SetSeasonPlanRateCommand, void> {
  constructor(
    private readonly seasons: SeasonRepository,
    private readonly budgets: OpenToBuyRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ seasonId, currencyCode, perEuro }: SetSeasonPlanRateCommand): Promise<void> {
    await this.uow.run(async () => {
      const season = await requireSeason(this.seasons, seasonId);
      const openToBuy = await this.budgets.load(seasonId);
      if (!openToBuy.setRate(season, currencyCode, perEuro)) {
        return;
      }
      await this.budgets.save(openToBuy);
      const type = perEuro === null ? SEASON_FACTS.planRateWithdrawn : SEASON_FACTS.planRateSet;
      await inscribe(this.journal, season, type, {
        currencyCode: CurrencyCode.of(currencyCode).code,
      });
    });
  }
}
