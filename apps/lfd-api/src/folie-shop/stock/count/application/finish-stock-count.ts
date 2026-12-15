import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ApprovalThresholdRepository } from "../../approval/domain/ports/approval-threshold.repository.js";
import { COUNT_FACTS } from "../domain/count-facts.js";
import { StockCountRepository } from "../domain/ports/stock-count.repository.js";
import { absoluteValue, hasUnvalued, valuedGaps } from "../domain/services/gap-valuation.js";
import { CountSettlement } from "./count-settlement.js";
import { mutateCount, settledDetail } from "./count-support.js";

export class FinishStockCountCommand {
  constructor(
    readonly countId: string,
    /** L'équipe confirme que ce qui n'est pas compté n'y est pas. */
    readonly missingIsAbsent: boolean,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Termine un inventaire** (`plan-stock.md`, § 5.8). Sous le seuil
 * d'approbation, ses écarts s'écrivent aussitôt, et le solde devient le
 * compté ; au-dessus, il attend une autre personne. Qui compte lit « à faire
 * approuver », jamais la valeur.
 */
@CommandHandler(FinishStockCountCommand)
export class FinishStockCountHandler implements ICommandHandler<FinishStockCountCommand, void> {
  constructor(
    private readonly counts: StockCountRepository,
    private readonly settlement: CountSettlement,
    private readonly thresholds: ApprovalThresholdRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ countId, missingIsAbsent, staffUserId }: FinishStockCountCommand): Promise<void> {
    return mutateCount(
      { counts: this.counts, journal: this.journal, uow: this.uow },
      countId,
      async (count) => {
        const threshold = await this.thresholds.load();
        const stock = await this.settlement.lock(count);
        count.finish({
          book: stock.book,
          by: staffUserId,
          at: this.clock.now(),
          missingIsAbsent,
          needsApproval: (gaps) => {
            const valued = valuedGaps(gaps, stock.values);
            return hasUnvalued(valued) || threshold.requiresApproval(absoluteValue(valued));
          },
        });
        if (count.status === "pending_approval") {
          return { type: COUNT_FACTS.submitted, detail: { gapLines: count.gaps.length } };
        }
        const released = await this.settlement.apply(count, stock);
        return { type: COUNT_FACTS.validated, detail: settledDetail(count, released) };
      },
    );
  }
}
