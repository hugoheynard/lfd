import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { VariantByBarcodeReader } from "../../../catalogue/channels/index.js";
import { AnnouncedPackagesReader } from "../../channels/purchasing/index.js";
import {
  scanTarget,
  type ScanReading,
  type ScanTarget,
  type SetAsideOutcome,
} from "../domain/entities/receipt-scan.js";
import { ReceiptNotFoundError } from "../domain/errors/receipt-errors.js";
import { ReceiptScanLog } from "../domain/ports/receipt-scan-log.js";
import { ReceiptReader } from "../domain/ports/receipt.reader.js";
import { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import { requireReceipt } from "./receipt-support.js";

export class RecordReceiptScansCommand {
  constructor(
    readonly receiptId: string,
    readonly readings: readonly ScanReading[],
  ) {}
}

type TargetOf = (code: string) => ScanTarget | SetAsideOutcome;

/**
 * Compte un lot de lectures (`plan-stock.md`, § 5.6, § 6). Le poste renvoie
 * ses lots quand le réseau revient : une lecture déjà reçue, seule ou dans un
 * lot recomposé, ne se compte pas deux fois. Un code que rien ne reconnaît
 * est mis de côté, jamais ignoré.
 *
 * Un lot entièrement déjà reçu passe même une fois la réception validée : le
 * poste apprend que rien ne reste à envoyer.
 *
 * @sans-journal chaque lecture est écrite, datée, et ne s'efface pas : elle
 * EST sa trace.
 */
@CommandHandler(RecordReceiptScansCommand)
export class RecordReceiptScansHandler implements ICommandHandler<RecordReceiptScansCommand, void> {
  constructor(
    private readonly reader: ReceiptReader,
    private readonly receipts: ReceiptRepository,
    private readonly log: ReceiptScanLog,
    private readonly variants: VariantByBarcodeReader,
    private readonly packages: AnnouncedPackagesReader,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: RecordReceiptScansCommand): Promise<void> {
    const readings = distinct(command.readings);
    const targetOf = await this.targets(command.receiptId, readings);
    await this.uow.run(async () => {
      const receipt = await requireReceipt(this.receipts, command.receiptId);
      const known = await this.log.known(
        receipt.id,
        readings.map((reading) => reading.scanId),
      );
      const fresh = readings.filter((reading) => !known.has(reading.scanId));
      if (fresh.length === 0) {
        return;
      }
      for (const reading of fresh) {
        receipt.record(reading, targetOf(reading.code), this.clock.now());
      }
      await this.receipts.save(receipt);
    });
  }

  /** Ce que chaque code désigne, lu avant le verrou : il ne dépend pas du compté. */
  private async targets(receiptId: string, readings: readonly ScanReading[]): Promise<TargetOf> {
    const receipt = await this.reader.one(receiptId);
    if (receipt === null) {
      throw new ReceiptNotFoundError(receiptId);
    }
    const codes = [...new Set(readings.map((reading) => reading.code))];
    const [skus, packages] = await Promise.all([
      this.variants.skusByCode(codes),
      this.packages.packagesByCode(receipt.shipmentId, codes),
    ]);
    return (code) => scanTarget(skus.get(code), packages.get(code) ?? []);
  }
}

/** Les lectures du lot, codes sans leurs blancs ; un identifiant répété ne compte qu'une fois. */
function distinct(readings: readonly ScanReading[]): readonly ScanReading[] {
  const byId = new Map<string, ScanReading>();
  for (const reading of readings) {
    if (!byId.has(reading.scanId)) {
      byId.set(reading.scanId, { ...reading, code: reading.code.trim() });
    }
  }
  return [...byId.values()];
}
