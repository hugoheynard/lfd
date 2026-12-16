import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { COUNT_FACTS } from "../domain/count-facts.js";
import { StockCountRepository } from "../domain/ports/stock-count.repository.js";
import { mutateCount } from "./count-support.js";

export class DismissCountScanCommand {
  constructor(
    readonly countId: string,
    readonly scanId: string,
    readonly staffUserId: string,
  ) {}
}

/** Écarte un code inconnu, une fois la pièce comptée à la main ; la lecture reste écrite. */
@CommandHandler(DismissCountScanCommand)
export class DismissCountScanHandler implements ICommandHandler<DismissCountScanCommand, void> {
  constructor(
    private readonly counts: StockCountRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ countId, scanId, staffUserId }: DismissCountScanCommand): Promise<void> {
    return mutateCount(
      { counts: this.counts, journal: this.journal, uow: this.uow },
      countId,
      (count) => {
        const scannedCode = count.dismissScan(scanId, staffUserId, this.clock.now());
        return Promise.resolve({
          type: COUNT_FACTS.scanDismissed,
          detail: { scanId, scannedCode },
        });
      },
    );
  }
}
