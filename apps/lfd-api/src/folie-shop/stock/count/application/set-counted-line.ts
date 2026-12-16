import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SellableVariantsReader } from "../../../catalogue/channels/index.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { refuseVirtualKits } from "../../kit/application/virtual-kit-guard.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { ShelfReader } from "../../shelf/domain/ports/shelf-reader.js";
import type { ShelfBook } from "../../shelf/domain/shelf-book.js";
import { COUNT_FACTS } from "../domain/count-facts.js";
import type { StockCount } from "../domain/entities/stock-count.js";
import { UnknownCountSkuError } from "../domain/errors/count-errors.js";
import { CountEntryLog } from "../domain/ports/count-entry-log.js";
import { StockCountRepository } from "../domain/ports/stock-count.repository.js";
import { binCodeIn, mutateCount } from "./count-support.js";

export class SetCountedLineCommand {
  constructor(
    readonly countId: string,
    /** Tiré au poste : un renvoi tardif ne repose pas le compté sur un autre solde. */
    readonly entryId: string,
    readonly binId: string,
    readonly sku: string,
    readonly counted: number,
    readonly staffUserId: string,
    /** Compté sans réseau, il y a tant de secondes. */
    readonly ageSeconds?: number | undefined,
  ) {}
}

/**
 * Pose à la main le compté d'un article à une adresse (`plan-stock.md`,
 * § 5.8) : un comptage neuf, qui remplace les lectures et relit le solde.
 */
@CommandHandler(SetCountedLineCommand)
export class SetCountedLineHandler implements ICommandHandler<SetCountedLineCommand, void> {
  constructor(
    private readonly counts: StockCountRepository,
    private readonly locations: StockLocationRepository,
    private readonly log: CountEntryLog,
    private readonly shelves: ShelfReader,
    private readonly variants: SellableVariantsReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly kits: VirtualKitsReader,
  ) {}

  execute(command: SetCountedLineCommand): Promise<void> {
    const { countId, entryId, binId, sku, counted, staffUserId, ageSeconds } = command;
    return mutateCount(
      { counts: this.counts, journal: this.journal, uow: this.uow },
      countId,
      async (count) => {
        if ((await this.log.known(countId, [entryId])).has(entryId)) {
          return null;
        }
        const location = await requireLocation(this.locations, count.locationId);
        const book = await this.shelves.at(location.id, [sku]);
        await this.assertKnown(count, sku, book);
        if (counted !== 0) {
          // Remettre à zéro reste permis : l'article a pu devenir virtuel en cours de comptage.
          await refuseVirtualKits(this.kits, [sku], "counted");
        }
        count.setCounted(entryId, { binId, binCode: binCodeIn(location, binId), sku }, counted, {
          book,
          by: staffUserId,
          at: this.clock.now(),
          ageSeconds,
        });
        return { type: COUNT_FACTS.lineCounted, detail: { binId, sku, countedPieces: counted } };
      },
    );
  }

  /** Un article de l'inventaire, du stock ou du catalogue : sinon c'est une faute de frappe. */
  private async assertKnown(count: StockCount, sku: string, book: ShelfBook): Promise<void> {
    const held = book.shelves.length > 0 || count.lines.some((line) => line.sku === sku);
    if (!held && !(await this.variants.sellabilityOf([sku])).has(sku)) {
      throw new UnknownCountSkuError([sku]);
    }
  }
}
