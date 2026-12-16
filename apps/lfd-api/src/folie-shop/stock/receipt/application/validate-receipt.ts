import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PurchaseReceiptDesk } from "../../channels/purchasing/index.js";
import type { StockPlace } from "../../ledger/domain/stock-posting-line.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { piecesOf } from "../domain/entities/receipt-state.js";
import type { Receipt } from "../domain/entities/receipt.js";
import type { ValuedReceipt } from "../domain/entities/valued-receipt.js";
import { QuarantineNotSingleError } from "../domain/errors/receipt-errors.js";
import {
  ReceiptAllocationPolicy,
  type EnteredPieces,
} from "../domain/ports/receipt-allocation.policy.js";
import { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import { WarehouseQuarantines } from "../domain/ports/warehouse-quarantines.js";
import { RECEIPT_FACTS } from "../domain/receipt-facts.js";
import { RECEIPT_SOURCE_TYPE, receiptPostingLines } from "../domain/services/receipt-posting.js";
import { journalReceipt, requireReceipt } from "./receipt-support.js";

export class ValidateReceiptCommand {
  constructor(readonly receiptId: string) {}
}

/** Un conteneur porte des centaines de lignes : la transaction grandit avec lui. */
const VALIDATION_TIMEOUT_MS = 30_000;

/**
 * **Valide la réception** (`plan-stock.md`, § 5.6) : les pièces entrent au
 * stock avec leur valeur, et les achats apprennent ce qui est arrivé, dans
 * une seule transaction. Définitif : une seconde validation est refusée.
 *
 * L'ordre des verrous compte. La réception d'abord, qui range deux
 * validations l'une derrière l'autre ; les commandes et le conteneur ensuite,
 * pour qu'aucun frais ne s'ajoute pendant la répartition ; la valeur des
 * articles enfin, que l'écriture au stock prend dans l'ordre des SKU.
 */
@CommandHandler(ValidateReceiptCommand)
export class ValidateReceiptHandler implements ICommandHandler<ValidateReceiptCommand, void> {
  constructor(
    private readonly receipts: ReceiptRepository,
    private readonly desk: PurchaseReceiptDesk,
    private readonly quarantines: WarehouseQuarantines,
    private readonly locations: StockLocationRepository,
    private readonly postings: StockPostings,
    private readonly allocation: ReceiptAllocationPolicy,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: ValidateReceiptCommand): Promise<void> {
    await this.uow.run(
      async () => {
        const receipt = await requireReceipt(this.receipts, command.receiptId);
        receipt.assertReady();
        const quarantine = receipt.damagedPieces > 0 ? await this.quarantineOf(receipt) : null;
        const purchase = await this.desk.hold(receipt.shipmentId, receipt.orderItemIds);
        const valued = receipt.validate(purchase, this.clock.now());
        await this.postings.post(
          { type: RECEIPT_SOURCE_TYPE, id: receipt.id },
          receiptPostingLines(valued.lines, receipt.offOrder, {
            receiving: { locationId: receipt.warehouseId, binId: receipt.binId },
            quarantine,
          }),
        );
        await this.receipts.save(receipt);
        await this.allocate(receipt, valued);
        await this.desk.receive(
          receipt.shipmentId,
          valued.lines.map((line) => ({
            orderItemId: line.orderItemId,
            pieces: piecesOf(line),
            attached: line.attached,
          })),
        );
        await this.allocation.review({
          ...{ id: receipt.id, reference: receipt.shipmentReference },
          warehouseId: receipt.warehouseId,
          skus: [...new Set([...valued.lines, ...receipt.offOrder].map(({ sku }) => sku))],
        });
        await this.announce(receipt, valued);
      },
      { timeoutMs: VALIDATION_TIMEOUT_MS },
    );
  }

  /** La quarantaine de l'entrepôt de réception, s'il n'y en a qu'une en service. */
  private async quarantineOf(receipt: Receipt): Promise<StockPlace> {
    const found = await this.quarantines.activeOf(receipt.warehouseId);
    const [only] = found;
    if (only === undefined || found.length > 1) {
      const warehouse = await requireLocation(this.locations, receipt.warehouseId);
      throw new QuarantineNotSingleError(
        warehouse.name,
        found.map((quarantine) => quarantine.name),
      );
    }
    return only.place;
  }

  private allocate(receipt: Receipt, valued: ValuedReceipt): Promise<void> {
    const good = new Map<string, number>();
    for (const { sku, good: pieces } of [...valued.lines, ...receipt.offOrder]) {
      good.set(sku, (good.get(sku) ?? 0) + pieces);
    }
    const items: readonly EnteredPieces[] = [...good]
      .filter(([, pieces]) => pieces > 0)
      .map(([sku, pieces]) => ({ sku, pieces }));
    return this.allocation.allocate({
      receiptId: receipt.id,
      warehouseId: receipt.warehouseId,
      binId: receipt.binId,
      items,
    });
  }

  private announce(receipt: Receipt, valued: ValuedReceipt): Promise<void> {
    const entered = [...valued.lines, ...receipt.offOrder];
    const offOrder = receipt.offOrder.reduce((sum, count) => sum + piecesOf(count), 0);
    return journalReceipt(this.journal, receipt, RECEIPT_FACTS.received, {
      warehouseId: receipt.warehouseId,
      goodPieces: entered.reduce((sum, line) => sum + line.good, 0),
      damagedPieces: entered.reduce((sum, line) => sum + line.damaged, 0),
      offOrderPieces: offOrder,
    });
  }
}
