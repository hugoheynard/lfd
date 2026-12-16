import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { COUNT_FACTS } from "../domain/count-facts.js";
import { CountEntryLog } from "../domain/ports/count-entry-log.js";
import { StockCountRepository } from "../domain/ports/stock-count.repository.js";
import { mutateCount } from "./count-support.js";

export class RecountLineCommand {
  constructor(
    readonly countId: string,
    /** Tiré au poste : un renvoi tardif n'efface pas le nouveau comptage. */
    readonly entryId: string,
    readonly binId: string,
    readonly sku: string,
    readonly staffUserId: string,
  ) {}
}

/** Remet une ligne à compter depuis zéro, avant de la rescanner (`plan-stock.md`, § 5.8). */
@CommandHandler(RecountLineCommand)
export class RecountLineHandler implements ICommandHandler<RecountLineCommand, void> {
  constructor(
    private readonly counts: StockCountRepository,
    private readonly log: CountEntryLog,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ countId, entryId, binId, sku, staffUserId }: RecountLineCommand): Promise<void> {
    return mutateCount(
      { counts: this.counts, journal: this.journal, uow: this.uow },
      countId,
      async (count) => {
        if ((await this.log.known(countId, [entryId])).has(entryId)) {
          return null;
        }
        count.recount(entryId, binId, sku, { by: staffUserId, at: this.clock.now() });
        return { type: COUNT_FACTS.lineRestarted, detail: { binId, sku } };
      },
    );
  }
}
