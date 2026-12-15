import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { COUNT_FACTS } from "../domain/count-facts.js";
import { StockCountRepository } from "../domain/ports/stock-count.repository.js";
import { mutateCount } from "./count-support.js";

export class CancelStockCountCommand {
  constructor(readonly countId: string) {}
}

/** Abandonne un inventaire qui n'est pas validé : rien ne change au stock. */
@CommandHandler(CancelStockCountCommand)
export class CancelStockCountHandler implements ICommandHandler<CancelStockCountCommand, void> {
  constructor(
    private readonly counts: StockCountRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ countId }: CancelStockCountCommand): Promise<void> {
    return mutateCount(
      { counts: this.counts, journal: this.journal, uow: this.uow },
      countId,
      (count) => {
        count.cancel(this.clock.now());
        return Promise.resolve({ type: COUNT_FACTS.cancelled });
      },
    );
  }
}
