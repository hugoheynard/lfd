import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { LOCATION_FACTS, LOCATION_SUBJECT } from "../domain/location-facts.js";
import { LocationNameHolders } from "../domain/ports/location-name-holders.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";
import { assertNameFree, requireLocation } from "./location-support.js";

export class RenameStockLocationCommand {
  constructor(
    readonly locationId: string,
    readonly name: string,
  ) {}
}

/**
 * Renomme un emplacement en service (`plan-stock.md`, § 5.1). Le stock, les
 * transferts et les inventaires le citent par son identifiant : rien d'autre
 * ne change. Le même nom renvoyé ne fait rien.
 */
@CommandHandler(RenameStockLocationCommand)
export class RenameStockLocationHandler implements ICommandHandler<
  RenameStockLocationCommand,
  void
> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly names: LocationNameHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ locationId, name }: RenameStockLocationCommand): Promise<void> {
    await this.uow.run(async () => {
      const location = await requireLocation(this.locations, locationId);
      const former = location.name;
      if (!location.rename(name)) {
        return;
      }
      await assertNameFree(this.names, location);
      await this.locations.save(location);
      await this.journal.append({
        type: LOCATION_FACTS.renamed,
        subjectType: LOCATION_SUBJECT,
        subjectId: location.id,
        payload: { subjectLabel: location.name, from: former, to: location.name },
      });
    });
  }
}
