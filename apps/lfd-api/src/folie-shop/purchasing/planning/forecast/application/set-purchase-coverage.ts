import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { CategoryNamesReader } from "../../../../catalogue/channels/index.js";
import {
  PLANNING_SETTING_FACTS,
  PLANNING_SETTING_SUBJECT,
} from "../../shared/domain/planning-setting-facts.js";
import { PurchaseCoverage } from "../domain/entities/purchase-coverage.js";
import { CoverageCategoryUnknownError } from "../domain/errors/forecast-errors.js";
import { PurchaseCoverageRepository } from "../domain/ports/purchase-coverages.js";

export class SetPurchaseCoverageCommand {
  constructor(
    readonly categoryId: string,
    readonly weeks: number,
  ) {}
}

/** Règle la couverture voulue d'une catégorie (`plan-stock.md`, § 10.3). */
@CommandHandler(SetPurchaseCoverageCommand)
export class SetPurchaseCoverageHandler implements ICommandHandler<
  SetPurchaseCoverageCommand,
  void
> {
  constructor(
    private readonly coverages: PurchaseCoverageRepository,
    private readonly categories: CategoryNamesReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ categoryId, weeks }: SetPurchaseCoverageCommand): Promise<void> {
    const name = (await this.categories.namesOf([categoryId])).get(categoryId);
    if (name === undefined) {
      throw new CoverageCategoryUnknownError(categoryId);
    }
    await this.uow.run(async () => {
      const known = await this.coverages.load(categoryId);
      const coverage = known ?? PurchaseCoverage.set(categoryId, weeks);
      if (known !== null && !known.change(weeks)) {
        return;
      }
      await this.coverages.save(coverage);
      await this.journal.append({
        type: PLANNING_SETTING_FACTS.coverageSet,
        subjectType: PLANNING_SETTING_SUBJECT,
        subjectId: categoryId,
        payload: { subjectLabel: name.fr, coverageWeeks: weeks },
      });
    });
  }
}
