import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { StockLocation } from "../domain/entities/stock-location.js";
import { TransitAlreadyOpenError } from "../domain/errors/location-errors.js";
import { LocationUniqueness } from "../domain/ports/location-uniqueness.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";

export class OpenTransitCommand {
  constructor(readonly name: string) {}
}

/**
 * Ouvre **le** transit de la société, sur sa seule adresse `TRANSIT`, et
 * rend son identifiant (`plan-stock.md`, § 5.1). Rejouée, l'ouverture bute
 * sur le transit qu'elle a ouvert (409).
 *
 * @sans-journal le plan ne nomme pas de fait d'emplacement (§ 11) ; la trace
 * du stock est son registre de mouvements.
 */
@CommandHandler(OpenTransitCommand)
export class OpenTransitHandler implements ICommandHandler<OpenTransitCommand, string> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly uniqueness: LocationUniqueness,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
  ) {}

  async execute(command: OpenTransitCommand): Promise<string> {
    const transit = StockLocation.openTransit({
      id: this.ids.next(),
      name: command.name,
      binId: this.ids.next(),
    });
    if (await this.uniqueness.transitExists()) {
      throw new TransitAlreadyOpenError();
    }
    await this.uow.run(() => this.locations.save(transit));
    return transit.id;
  }
}
