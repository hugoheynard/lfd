import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { CategoryNamesReader } from "../../../../catalogue/channels/index.js";
import {
  PLANNING_SETTING_FACTS,
  PLANNING_SETTING_SUBJECT,
} from "../../shared/domain/planning-setting-facts.js";
import { PurchaseCoverageRepository } from "../domain/ports/purchase-coverages.js";

export class WithdrawPurchaseCoverageCommand {
  constructor(readonly categoryId: string) {}
}

/** Retire la couverture voulue d'une catégorie : plus rien ne s'y propose tant qu'on n'en règle pas une autre. */
@CommandHandler(WithdrawPurchaseCoverageCommand)
export class WithdrawPurchaseCoverageHandler implements ICommandHandler<
  WithdrawPurchaseCoverageCommand,
  void
> {
  constructor(
    private readonly coverages: PurchaseCoverageRepository,
    private readonly categories: CategoryNamesReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ categoryId }: WithdrawPurchaseCoverageCommand): Promise<void> {
    const name = (await this.categories.namesOf([categoryId])).get(categoryId);
    await this.uow.run(async () => {
      const coverage = await this.coverages.load(categoryId);
      if (coverage === null || !coverage.withdraw(this.clock.now())) {
        return;
      }
      await this.coverages.save(coverage);
      await this.journal.append({
        type: PLANNING_SETTING_FACTS.coverageWithdrawn,
        subjectType: PLANNING_SETTING_SUBJECT,
        subjectId: categoryId,
        payload: { subjectLabel: name?.fr ?? categoryId },
      });
    });
  }
}
