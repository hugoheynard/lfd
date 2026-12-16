import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { STOCK_LOCATION_SUBJECT } from "../../shared/domain/stock-gesture-facts.js";
import type { WebSourceSettings } from "../domain/entities/web-source.js";
import { WebSourceRepository } from "../domain/ports/web-source.repository.js";
import { WEB_SOURCE_FACTS } from "../domain/source-facts.js";

export class ConfigureWebSourceCommand {
  constructor(
    readonly locationId: string,
    readonly settings: WebSourceSettings,
  ) {}
}

/**
 * Règle ce qu'une boutique ouvre à la vente en ligne (`plan-stock.md`, § 7.4).
 * La fermer ne relâche rien : une commande déjà réservée y reste à servir.
 */
@CommandHandler(ConfigureWebSourceCommand)
export class ConfigureWebSourceHandler implements ICommandHandler<ConfigureWebSourceCommand, void> {
  constructor(
    private readonly sources: WebSourceRepository,
    private readonly locations: StockLocationRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ locationId, settings }: ConfigureWebSourceCommand): Promise<void> {
    await this.uow.run(async () => {
      const shop = await requireLocation(this.locations, locationId);
      const source = await this.sources.load(locationId);
      if (!source.configure(shop, settings)) {
        return;
      }
      await this.sources.save(source);
      const { pickup, shipping, priority, safetyStock } = source.settings;
      await this.journal.append({
        type: WEB_SOURCE_FACTS.set,
        subjectType: STOCK_LOCATION_SUBJECT,
        subjectId: locationId,
        payload: {
          ...{ subjectLabel: shop.name, webPickup: pickup, webShipping: shipping },
          ...{ webPriority: priority, safetyStock },
        },
      });
    });
  }
}
