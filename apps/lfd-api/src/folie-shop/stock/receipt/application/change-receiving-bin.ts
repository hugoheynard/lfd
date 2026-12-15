import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import { RECEIPT_FACTS } from "../domain/receipt-facts.js";
import { mutateReceipt, receivingBin } from "./receipt-support.js";

export class ChangeReceivingBinCommand {
  constructor(
    readonly receiptId: string,
    readonly binId: string,
  ) {}
}

/**
 * Change l'adresse où la réception range, avant sa validation : un conteneur
 * ne se reçoit qu'une fois, et une adresse archivée entre-temps ne doit pas
 * retenir la marchandise dehors.
 */
@CommandHandler(ChangeReceivingBinCommand)
export class ChangeReceivingBinHandler implements ICommandHandler<ChangeReceivingBinCommand, void> {
  constructor(
    private readonly receipts: ReceiptRepository,
    private readonly locations: StockLocationRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ChangeReceivingBinCommand): Promise<void> {
    return mutateReceipt(
      { receipts: this.receipts, journal: this.journal, uow: this.uow },
      command.receiptId,
      RECEIPT_FACTS.binChanged,
      async (receipt) => {
        const warehouse = await requireLocation(this.locations, receipt.warehouseId);
        const binId = receivingBin(warehouse, command.binId);
        return receipt.changeBin(binId) ? { binId } : null;
      },
    );
  }
}
