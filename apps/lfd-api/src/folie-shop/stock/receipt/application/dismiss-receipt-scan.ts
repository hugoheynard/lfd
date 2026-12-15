import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import { RECEIPT_FACTS } from "../domain/receipt-facts.js";
import { mutateReceipt } from "./receipt-support.js";

export class DismissReceiptScanCommand {
  constructor(
    readonly receiptId: string,
    readonly scanId: string,
  ) {}
}

/**
 * Écarte une lecture mise de côté : la pièce a été comptée à la main, ou il
 * n'y en avait pas. La lecture reste écrite, et la réception peut se valider.
 */
@CommandHandler(DismissReceiptScanCommand)
export class DismissReceiptScanHandler implements ICommandHandler<DismissReceiptScanCommand, void> {
  constructor(
    private readonly receipts: ReceiptRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute(command: DismissReceiptScanCommand): Promise<void> {
    return mutateReceipt(
      { receipts: this.receipts, journal: this.journal, uow: this.uow },
      command.receiptId,
      RECEIPT_FACTS.scanDismissed,
      (receipt) => {
        const { scanId, code } = receipt.dismissScan(command.scanId, this.clock.now());
        return { scanId, scannedCode: code };
      },
    );
  }
}
