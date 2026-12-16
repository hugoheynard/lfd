import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { StockLocation } from "../domain/entities/stock-location.js";
import { OnlineAlreadyHostedError } from "../domain/errors/location-errors.js";
import { LocationUniqueness } from "../domain/ports/location-uniqueness.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";
import { holdLocation } from "./location-support.js";

export class OpenOnlineLocationCommand {
  constructor(
    readonly name: string,
    readonly hostId: string,
  ) {}
}

/**
 * Ouvre l'en-ligne d'un entrepôt, et rend son identifiant (`plan-stock.md`,
 * § 5.1) : le stock que la boutique en ligne peut vendre, rangé sur les
 * adresses de l'entrepôt qui l'héberge. Un entrepôt n'en héberge qu'un actif ;
 * rejouée, l'ouverture bute sur celui qu'elle a ouvert (409).
 *
 * @sans-journal le plan ne nomme pas de fait d'emplacement (§ 11) ; la trace
 * du stock est son registre de mouvements.
 */
@CommandHandler(OpenOnlineLocationCommand)
export class OpenOnlineLocationHandler implements ICommandHandler<
  OpenOnlineLocationCommand,
  string
> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly uniqueness: LocationUniqueness,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
  ) {}

  async execute(command: OpenOnlineLocationCommand): Promise<string> {
    return this.uow.run(async () => {
      // Verrouillé : l'entrepôt ne s'archive pas pendant qu'on ouvre chez lui.
      const host = await holdLocation(this.locations, command.hostId);
      const online = StockLocation.openOnline({ id: this.ids.next(), name: command.name, host });
      if (await this.uniqueness.hasActiveOnline(host.id)) {
        throw new OnlineAlreadyHostedError(host.name);
      }
      await this.locations.save(online);
      return online.id;
    });
  }
}
