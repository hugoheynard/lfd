import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { LOCATION_FACTS, LOCATION_SUBJECT } from "../domain/location-facts.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";
import { requireLocation } from "./location-support.js";

export class ReopenStockBinCommand {
  constructor(
    readonly locationId: string,
    readonly binId: string,
  ) {}
}

/** Remet en service une adresse archivée (`plan-stock.md`, § 5.2) ; déjà en service, rien ne change. */
@CommandHandler(ReopenStockBinCommand)
export class ReopenStockBinHandler implements ICommandHandler<ReopenStockBinCommand, void> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ locationId, binId }: ReopenStockBinCommand): Promise<void> {
    await this.uow.run(async () => {
      const location = await requireLocation(this.locations, locationId);
      const code = location.reopenBin(binId);
      if (code === null) {
        return;
      }
      await this.locations.save(location);
      await this.journal.append({
        type: LOCATION_FACTS.binReopened,
        subjectType: LOCATION_SUBJECT,
        subjectId: location.id,
        payload: { subjectLabel: location.name, bin: code },
      });
    });
  }
}
