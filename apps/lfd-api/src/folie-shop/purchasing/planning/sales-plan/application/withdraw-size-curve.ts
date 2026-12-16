import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { CategoryNamesReader } from "../../../../catalogue/channels/index.js";
import {
  PLANNING_SETTING_FACTS,
  PLANNING_SETTING_SUBJECT,
} from "../../shared/domain/planning-setting-facts.js";
import { SizeCurveRepository } from "../domain/ports/size-curves.js";

export class WithdrawSizeCurveCommand {
  constructor(readonly categoryId: string) {}
}

/** Retire la courbe saisie d'une catégorie : elle ne répartit plus rien, et reste écrite. */
@CommandHandler(WithdrawSizeCurveCommand)
export class WithdrawSizeCurveHandler implements ICommandHandler<WithdrawSizeCurveCommand, void> {
  constructor(
    private readonly curves: SizeCurveRepository,
    private readonly categories: CategoryNamesReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ categoryId }: WithdrawSizeCurveCommand): Promise<void> {
    const name = (await this.categories.namesOf([categoryId])).get(categoryId);
    await this.uow.run(async () => {
      const curve = await this.curves.load(categoryId);
      if (curve === null || !curve.withdraw(this.clock.now())) {
        return;
      }
      await this.curves.save(curve);
      await this.journal.append({
        type: PLANNING_SETTING_FACTS.sizeCurveWithdrawn,
        subjectType: PLANNING_SETTING_SUBJECT,
        subjectId: categoryId,
        payload: { subjectLabel: name?.fr ?? categoryId },
      });
    });
  }
}
