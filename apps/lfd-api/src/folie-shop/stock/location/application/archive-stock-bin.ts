import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { LocationOccupancy } from "../domain/ports/location-occupancy.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";
import { holdLocation } from "./location-support.js";

export class ArchiveStockBinCommand {
  constructor(
    readonly locationId: string,
    readonly binId: string,
  ) {}
}

/**
 * Archive une adresse vide (`plan-stock.md`, § 5.2). Archiver une adresse
 * archivée ne fait rien. La lecture du stock posé et l'écriture partagent la
 * transaction, et le verrou de l'emplacement en écarte toute entrée de pièces.
 *
 * @sans-journal le plan ne nomme pas de fait d'emplacement (§ 11) ; la trace
 * du stock est son registre de mouvements.
 */
@CommandHandler(ArchiveStockBinCommand)
export class ArchiveStockBinHandler implements ICommandHandler<ArchiveStockBinCommand, void> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly occupancy: LocationOccupancy,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveStockBinCommand): Promise<void> {
    await this.uow.run(async () => {
      const location = await holdLocation(this.locations, command.locationId);
      const holdsStock = await this.occupancy.binHoldsStock(command.binId);
      if (location.archiveBin(command.binId, holdsStock)) {
        await this.locations.save(location);
      }
    });
  }
}
