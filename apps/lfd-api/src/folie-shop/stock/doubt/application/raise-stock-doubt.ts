import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SellableVariantsReader } from "../../../catalogue/channels/index.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { refuseVirtualKits } from "../../kit/application/virtual-kit-guard.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { requireLocation } from "../../location/application/location-support.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import {
  STOCK_GESTURE_FACTS,
  STOCK_LOCATION_SUBJECT,
} from "../../shared/domain/stock-gesture-facts.js";
import { ShelfReader } from "../../shelf/domain/ports/shelf-reader.js";
import { StockDoubt } from "../domain/entities/stock-doubt.js";
import { UnknownDoubtSkuError } from "../domain/errors/doubt-errors.js";
import { StockDoubtRepository } from "../domain/ports/stock-doubt.repository.js";

export class RaiseStockDoubtCommand {
  constructor(
    readonly locationId: string,
    readonly binId: string,
    readonly sku: string,
  ) {}
}

/**
 * **« L'étagère est vide »** (`plan-stock.md`, § 10.4) : signale un solde
 * douteux. Aucune pièce ne bouge.
 *
 * Le verrou est celui de la valeur de l'article, que prend aussi un inventaire
 * qui lève un doute : un signalement ne se perd pas dans une validation en
 * cours.
 */
@CommandHandler(RaiseStockDoubtCommand)
export class RaiseStockDoubtHandler implements ICommandHandler<RaiseStockDoubtCommand, void> {
  constructor(
    private readonly doubts: StockDoubtRepository,
    private readonly locations: StockLocationRepository,
    private readonly shelves: ShelfReader,
    private readonly variants: SellableVariantsReader,
    private readonly values: StockValues,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly kits: VirtualKitsReader,
  ) {}

  async execute({ locationId, binId, sku }: RaiseStockDoubtCommand): Promise<void> {
    await this.uow.run(async () => {
      const location = await requireLocation(this.locations, locationId);
      await this.assertKnown(location, sku);
      await refuseVirtualKits(this.kits, [sku], "counted");
      await this.values.lockMany([sku]);
      const at = this.clock.now();
      const [open] = await this.doubts.openAt(locationId, [sku]);
      open?.repeat(location, binId, at);
      await this.doubts.save(
        open ?? StockDoubt.raise({ id: this.ids.next(), location, sku, binId, at }),
      );
      await this.journal.append({
        type: STOCK_GESTURE_FACTS.doubtRaised,
        subjectType: STOCK_LOCATION_SUBJECT,
        subjectId: location.id,
        payload: { subjectLabel: location.name, sku, binId },
      });
    });
  }

  /** Un article du catalogue ou d'une étagère d'ici : sinon c'est une faute de frappe. */
  private async assertKnown(location: StockLocation, sku: string): Promise<void> {
    if (
      !(await this.variants.sellabilityOf([sku])).has(sku) &&
      (await this.shelves.at(location.id, [sku])).shelves.length === 0
    ) {
      throw new UnknownDoubtSkuError(sku);
    }
  }
}
