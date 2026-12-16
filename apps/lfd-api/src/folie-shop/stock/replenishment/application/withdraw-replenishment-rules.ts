import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import {
  STOCK_GESTURE_FACTS,
  STOCK_LOCATION_SUBJECT,
} from "../../shared/domain/stock-gesture-facts.js";
import { ReplenishmentRuleRepository } from "../domain/ports/replenishment-rule.repository.js";

export class WithdrawReplenishmentRulesCommand {
  constructor(
    readonly locationId: string,
    readonly skus: readonly string[],
  ) {}
}

/** Retire des seuils (`plan-stock.md`, § 10.1) : ils ne proposent plus rien, et restent écrits. */
@CommandHandler(WithdrawReplenishmentRulesCommand)
export class WithdrawReplenishmentRulesHandler implements ICommandHandler<
  WithdrawReplenishmentRulesCommand,
  void
> {
  constructor(
    private readonly rules: ReplenishmentRuleRepository,
    private readonly locations: StockLocationRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ locationId, skus }: WithdrawReplenishmentRulesCommand): Promise<void> {
    await this.uow.run(async () => {
      const location = await requireLocation(this.locations, locationId);
      const rules = [...(await this.rules.loadMany(locationId, skus)).values()];
      const at = this.clock.now();
      const withdrawn = rules.filter((rule) => rule.withdraw(at));
      if (withdrawn.length === 0) {
        return;
      }
      await this.rules.saveMany(withdrawn);
      await this.journal.append({
        type: STOCK_GESTURE_FACTS.replenishmentWithdrawn,
        subjectType: STOCK_LOCATION_SUBJECT,
        subjectId: location.id,
        payload: { subjectLabel: location.name, skus: withdrawn.map(({ sku }) => sku) },
      });
    });
  }
}
