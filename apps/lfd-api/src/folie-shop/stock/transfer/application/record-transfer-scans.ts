import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { VariantByBarcodeReader } from "../../../catalogue/channels/index.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { distinctReadings } from "../../shared/domain/scan-readings.js";
import type { ScanPhase, TransferReading } from "../domain/entities/transfer-state.js";
import { TransferScanLog } from "../domain/ports/transfer-scan-log.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { assertPickedFrom, requireTransfer } from "./transfer-support.js";

export class RecordTransferScansCommand {
  constructor(
    readonly transferId: string,
    readonly phase: ScanPhase,
    readonly readings: readonly Omit<TransferReading, "phase">[],
  ) {}
}

/**
 * Compte un lot de lectures, au prélèvement ou à l'arrivée (`plan-stock.md`,
 * § 5.7, § 6). Une lecture déjà reçue ne se compte pas deux fois, même dans un
 * lot recomposé ; un code inconnu est mis de côté, jamais ignoré. Un lot
 * entièrement déjà reçu passe même une fois le comptage fermé : le poste
 * apprend que rien ne reste à envoyer.
 *
 * @sans-journal chaque lecture est écrite, datée, et ne s'efface pas : elle
 * EST sa trace.
 */
@CommandHandler(RecordTransferScansCommand)
export class RecordTransferScansHandler implements ICommandHandler<
  RecordTransferScansCommand,
  void
> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly locations: StockLocationRepository,
    private readonly log: TransferScanLog,
    private readonly variants: VariantByBarcodeReader,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ transferId, phase, readings }: RecordTransferScansCommand): Promise<void> {
    const batch = distinctReadings(readings);
    const skus = await this.variants.skusByCode([...new Set(batch.map(({ code }) => code))]);
    await this.uow.run(async () => {
      const transfer = await requireTransfer(this.transfers, transferId);
      const known = await this.log.known(
        transferId,
        phase,
        batch.map((reading) => reading.scanId),
      );
      const fresh = batch.filter((reading) => !known.has(reading.scanId));
      if (fresh.length === 0) {
        return;
      }
      for (const reading of fresh) {
        transfer.record({ ...reading, phase }, skus.get(reading.code) ?? null, this.clock.now());
      }
      await assertPickedFrom(
        this.locations,
        transfer.originId,
        fresh.flatMap(({ binId }) => (binId === null ? [] : [binId])),
      );
      await this.transfers.save(transfer);
    });
  }
}
