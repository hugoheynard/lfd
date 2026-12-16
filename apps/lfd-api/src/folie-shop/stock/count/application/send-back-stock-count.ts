import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { COUNT_FACTS } from "../domain/count-facts.js";
import { StockCountRepository } from "../domain/ports/stock-count.repository.js";
import { mutateCount } from "./count-support.js";

export class SendBackStockCountCommand {
  constructor(
    readonly countId: string,
    readonly reason: string,
  ) {}
}

/** Renvoie un inventaire au comptage, avec le motif ; ce qui est compté reste (`plan-stock.md`, § 5.8). */
@CommandHandler(SendBackStockCountCommand)
export class SendBackStockCountHandler implements ICommandHandler<SendBackStockCountCommand, void> {
  constructor(
    private readonly counts: StockCountRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute({ countId, reason }: SendBackStockCountCommand): Promise<void> {
    return mutateCount(
      { counts: this.counts, journal: this.journal, uow: this.uow },
      countId,
      (count) =>
        Promise.resolve({ type: COUNT_FACTS.sentBack, detail: { reason: count.sendBack(reason) } }),
    );
  }
}
