import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { LocationOccupancy } from "../domain/ports/location-occupancy.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";
import { holdWithHost } from "./location-support.js";

export class ArchiveStockLocationCommand {
  constructor(readonly locationId: string) {}
}

/**
 * Archive un emplacement vide (`plan-stock.md`, § 5.1) : ni physique ni
 * réservation, et, pour un entrepôt, plus d'en-ligne ni de quarantaine
 * actifs, ni transfert en chemin vers lui ; pour un en-ligne, plus de
 * précommande ouverte. Archiver un emplacement archivé ne fait rien.
 *
 * Son verrou s'exclut avec celui de tout geste qui y pose ou y promet des pièces
 * (`keepLocations`) : ce qui se lit ici ne change plus avant l'écriture.
 *
 * @sans-journal le plan ne nomme pas de fait d'emplacement (§ 11) ; la trace
 * du stock est son registre de mouvements.
 */
@CommandHandler(ArchiveStockLocationCommand)
export class ArchiveStockLocationHandler implements ICommandHandler<
  ArchiveStockLocationCommand,
  void
> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly occupancy: LocationOccupancy,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveStockLocationCommand): Promise<void> {
    await this.uow.run(async () => {
      const { location } = await holdWithHost(this.locations, command.locationId);
      const facts = {
        holdsStock: await this.occupancy.holdsStock(location.id),
        activeHosted: await this.occupancy.activeHostedNames(location.id),
        incomingTransfers: await this.occupancy.incomingTransfers(location.id),
        preorderedSkus: await this.occupancy.preorderedSkus(location.id),
      };
      if (location.archive(facts)) {
        await this.locations.save(location);
      }
    });
  }
}
