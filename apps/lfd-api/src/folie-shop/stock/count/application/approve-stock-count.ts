import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { COUNT_FACTS } from "../domain/count-facts.js";
import { StockCountRepository } from "../domain/ports/stock-count.repository.js";
import { CountSettlement } from "./count-settlement.js";
import { mutateCount, settledDetail } from "./count-support.js";

export class ApproveStockCountCommand {
  constructor(
    readonly countId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Approuve un inventaire** au-dessus du seuil (`plan-stock.md`, § 5.8) : ses
 * écarts s'appliquent au solde du moment. La personne n'a ni ouvert, ni
 * compté, ni terminé ; la permission seule ne le garantit pas.
 *
 * @throws {OwnCountApprovalError | CountAlreadyCorrectedError | CountNoLongerCoveredError}
 */
@CommandHandler(ApproveStockCountCommand)
export class ApproveStockCountHandler implements ICommandHandler<ApproveStockCountCommand, void> {
  constructor(
    private readonly counts: StockCountRepository,
    private readonly settlement: CountSettlement,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ countId, staffUserId }: ApproveStockCountCommand): Promise<void> {
    return mutateCount(
      { counts: this.counts, journal: this.journal, uow: this.uow },
      countId,
      async (count) => {
        const stock = await this.settlement.lock(count);
        count.approve({ book: stock.book, by: staffUserId, at: this.clock.now() });
        const released = await this.settlement.apply(count, stock);
        return { type: COUNT_FACTS.approved, detail: settledDetail(count, released) };
      },
    );
  }
}
