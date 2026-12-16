import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { STOCK_GESTURE_FACTS } from "../../shared/domain/stock-gesture-facts.js";
import type { CountCadenceSnapshot } from "../domain/entities/count-cadence.js";
import { CountCadenceRepository } from "../domain/ports/count-cadence.repository.js";

const CADENCE_SUBJECT = "folie_shop_stock_setting";
const CADENCE_ID = "count_cadence";
const CADENCE_LABEL = "Fréquences de l'inventaire tournant";

export class SetCountCadenceCommand {
  constructor(readonly cadence: CountCadenceSnapshot) {}
}

/** Règle tous les combien de mois se compte chaque classe d'articles (`plan-stock.md`, § 10.4). */
@CommandHandler(SetCountCadenceCommand)
export class SetCountCadenceHandler implements ICommandHandler<SetCountCadenceCommand, void> {
  constructor(
    private readonly cadences: CountCadenceRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ cadence: next }: SetCountCadenceCommand): Promise<void> {
    await this.uow.run(async () => {
      const cadence = await this.cadences.load();
      if (!cadence.change(next)) {
        return;
      }
      await this.cadences.save(cadence);
      const { aMonths, bMonths, cMonths } = cadence.toPersistence();
      await this.journal.append({
        type: STOCK_GESTURE_FACTS.countCadenceSet,
        subjectType: CADENCE_SUBJECT,
        subjectId: CADENCE_ID,
        payload: { subjectLabel: CADENCE_LABEL, aMonths, bMonths, cMonths },
      });
    });
  }
}
