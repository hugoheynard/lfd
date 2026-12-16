import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { PreorderBook } from "../domain/ports/preorder-book.js";
import { PREORDER_FACTS } from "../domain/preorder-facts.js";
import { PreorderReleases } from "./preorder-releases.js";
import { inscribeCap } from "./preorder-support.js";

export class ClosePreorderQuotaCommand {
  constructor(
    readonly locationId: string,
    readonly sku: string,
  ) {}
}

/**
 * **Ne plus rien vendre d'avance** (`plan-stock.md`, § 7.2) : le contingent
 * descend à ce que des clients ont déjà précommandé, et ces précommandes
 * seront servies. Fermer un contingent fermé ne fait rien.
 */
@CommandHandler(ClosePreorderQuotaCommand)
export class ClosePreorderQuotaHandler implements ICommandHandler<ClosePreorderQuotaCommand, void> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly book: PreorderBook,
    private readonly releases: PreorderReleases,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ locationId, sku }: ClosePreorderQuotaCommand): Promise<void> {
    await this.uow.run(async () => {
      const online = await requireLocation(this.locations, locationId);
      const quota = await this.book.hold(locationId, sku);
      if (quota === null) {
        return;
      }
      await this.releases.settleDue(quota);
      const change = quota.close();
      await this.book.save(quota);
      if (change !== null) {
        await inscribeCap(this.journal, PREORDER_FACTS.closed, online, sku, change);
      }
    });
  }
}
