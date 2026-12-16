import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { VariantByBarcodeReader } from "../../../catalogue/channels/index.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { stockedSkus } from "../../kit/application/virtual-kit-guard.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { distinctReadings } from "../../shared/domain/scan-readings.js";
import { ShelfReader } from "../../shelf/domain/ports/shelf-reader.js";
import type { CountReading } from "../domain/entities/count-state.js";
import { CountEntryLog } from "../domain/ports/count-entry-log.js";
import { StockCountRepository } from "../domain/ports/stock-count.repository.js";
import { binCodeIn, COUNT_TIMEOUT_MS, requireCount } from "./count-support.js";

export class RecordCountScansCommand {
  constructor(
    readonly countId: string,
    readonly readings: readonly CountReading[],
    readonly staffUserId: string,
  ) {}
}

/**
 * Compte un lot de lectures (`plan-stock.md`, § 5.8, § 6) : une pièce par
 * lecture, et le solde du moment relu avec elle. Une lecture déjà reçue ne se
 * compte pas deux fois, même dans un lot recomposé ; une lecture ancienne dont
 * l'étagère a bougé depuis met sa ligne à recompter ; un code inconnu, ou celui
 * d'un kit virtuel, est mis de côté, jamais ignoré.
 *
 * @throws {OutOfCountScopeError} une pièce hors de ce qu'on compte : rien du lot n'est compté.
 *
 * @sans-journal chaque lecture est écrite, datée, signée, et ne s'efface pas :
 * elle EST sa trace.
 */
@CommandHandler(RecordCountScansCommand)
export class RecordCountScansHandler implements ICommandHandler<RecordCountScansCommand, void> {
  constructor(
    private readonly counts: StockCountRepository,
    private readonly locations: StockLocationRepository,
    private readonly log: CountEntryLog,
    private readonly shelves: ShelfReader,
    private readonly variants: VariantByBarcodeReader,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly kits: VirtualKitsReader,
  ) {}

  async execute({ countId, readings, staffUserId }: RecordCountScansCommand): Promise<void> {
    const batch = distinctReadings(readings);
    const codes = [...new Set(batch.map(({ code }) => code))];
    const skus = await stockedSkus(this.kits, await this.variants.skusByCode(codes));
    await this.uow.run(
      async () => {
        const count = await requireCount(this.counts, countId);
        const known = await this.log.known(
          countId,
          batch.map((reading) => reading.scanId),
        );
        const fresh = batch.filter((reading) => !known.has(reading.scanId));
        if (fresh.length === 0) {
          return;
        }
        const location = await requireLocation(this.locations, count.locationId);
        const book = await this.shelves.at(location.id, [...new Set(skus.values())]);
        const moment = { book, by: staffUserId, at: this.clock.now() };
        for (const reading of fresh) {
          const binCode = binCodeIn(location, reading.binId);
          count.record(reading, { sku: skus.get(reading.code) ?? null, binCode }, moment);
        }
        await this.counts.save(count);
      },
      { timeoutMs: COUNT_TIMEOUT_MS },
    );
  }
}
