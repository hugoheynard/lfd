import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { CategoryNamesReader } from "../../../../catalogue/channels/index.js";
import {
  PLANNING_SETTING_FACTS,
  PLANNING_SETTING_SUBJECT,
} from "../../shared/domain/planning-setting-facts.js";
import { SizeCurve, type SizeWeight } from "../domain/entities/size-curve.js";
import { CurveCategoryUnknownError } from "../domain/errors/sales-plan-errors.js";
import { SizeCurveRepository } from "../domain/ports/size-curves.js";

export class SetSizeCurveCommand {
  constructor(
    readonly categoryId: string,
    readonly weights: readonly SizeWeight[],
  ) {}
}

/** Saisit la courbe de tailles d'une catégorie (`plan-stock.md`, § 10.3 bis). */
@CommandHandler(SetSizeCurveCommand)
export class SetSizeCurveHandler implements ICommandHandler<SetSizeCurveCommand, void> {
  constructor(
    private readonly curves: SizeCurveRepository,
    private readonly categories: CategoryNamesReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ categoryId, weights }: SetSizeCurveCommand): Promise<void> {
    const name = (await this.categories.namesOf([categoryId])).get(categoryId);
    if (name === undefined) {
      throw new CurveCategoryUnknownError(categoryId);
    }
    await this.uow.run(async () => {
      const known = await this.curves.load(categoryId);
      const curve = known ?? SizeCurve.set(categoryId, weights);
      if (known !== null && !known.change(weights)) {
        return;
      }
      await this.curves.save(curve);
      await this.journal.append({
        type: PLANNING_SETTING_FACTS.sizeCurveSet,
        subjectType: PLANNING_SETTING_SUBJECT,
        subjectId: categoryId,
        payload: { subjectLabel: name.fr, weights: curve.toPersistence().weights },
      });
    });
  }
}
