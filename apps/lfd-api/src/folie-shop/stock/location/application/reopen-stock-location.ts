import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { StockLocation } from "../domain/entities/stock-location.js";
import { LOCATION_FACTS, LOCATION_SUBJECT } from "../domain/location-facts.js";
import { LocationNameHolders } from "../domain/ports/location-name-holders.js";
import { LocationUniqueness } from "../domain/ports/location-uniqueness.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";
import { assertNameFree, requireLocation } from "./location-support.js";

export class ReopenStockLocationCommand {
  constructor(readonly locationId: string) {}
}

/**
 * Remet en service un emplacement archivé (`plan-stock.md`, § 5.1), avec les
 * adresses qu'il avait, chacune dans son état. Rouvrir un emplacement en
 * service ne fait rien.
 */
@CommandHandler(ReopenStockLocationCommand)
export class ReopenStockLocationHandler implements ICommandHandler<
  ReopenStockLocationCommand,
  void
> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly uniqueness: LocationUniqueness,
    private readonly names: LocationNameHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ locationId }: ReopenStockLocationCommand): Promise<void> {
    await this.uow.run(async () => {
      const location = await requireLocation(this.locations, locationId);
      const host = await this.hostOf(location);
      const onlineTaken =
        location.kind === "online" &&
        host !== null &&
        (await this.uniqueness.hasActiveOnline(host.id));
      if (!location.reopen({ host, onlineTaken })) {
        return;
      }
      await assertNameFree(this.names, location);
      await this.locations.save(location);
      await this.journal.append({
        type: LOCATION_FACTS.reopened,
        subjectType: LOCATION_SUBJECT,
        subjectId: location.id,
        payload: { subjectLabel: location.name },
      });
    });
  }

  private async hostOf({ hostedInId }: StockLocation): Promise<StockLocation | null> {
    return hostedInId === null ? null : requireLocation(this.locations, hostedInId);
  }
}
