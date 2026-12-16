import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";
import { holdLocation } from "./location-support.js";

export class AddStockBinCommand {
  constructor(
    readonly locationId: string,
    readonly code: string,
  ) {}
}

/**
 * Ajoute une adresse à un entrepôt, une boutique ou une quarantaine, et rend
 * son identifiant (`plan-stock.md`, § 5.2). Rejouée, elle bute sur le code
 * qu'elle a créé (409).
 *
 * @sans-journal le plan ne nomme pas de fait d'emplacement (§ 11) ; la trace
 * du stock est son registre de mouvements.
 */
@CommandHandler(AddStockBinCommand)
export class AddStockBinHandler implements ICommandHandler<AddStockBinCommand, string> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
  ) {}

  async execute(command: AddStockBinCommand): Promise<string> {
    const binId = this.ids.next();
    await this.uow.run(async () => {
      const location = await holdLocation(this.locations, command.locationId);
      location.addBin(binId, command.code);
      await this.locations.save(location);
    });
    return binId;
  }
}
