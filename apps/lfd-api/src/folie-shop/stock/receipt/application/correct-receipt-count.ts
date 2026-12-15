import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { VariantByBarcodeReader } from "../../../catalogue/channels/index.js";
import { UnknownReceivedSkuError } from "../domain/errors/receipt-errors.js";
import { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import { RECEIPT_FACTS } from "../domain/receipt-facts.js";
import type { Counted } from "../domain/services/receipt-imputation.js";
import { mutateReceipt } from "./receipt-support.js";

export class CorrectReceiptCountCommand {
  constructor(
    readonly receiptId: string,
    readonly sku: string,
    readonly counted: Counted,
  ) {}
}

/**
 * Pose à la main le compté d'un SKU, bon et abîmé (`plan-stock.md`, § 5.6,
 * § 6) : il remplace ce que les lectures avaient donné. Un SKU que le
 * conteneur n'annonçait pas se saisit aussi, s'il existe au catalogue.
 */
@CommandHandler(CorrectReceiptCountCommand)
export class CorrectReceiptCountHandler implements ICommandHandler<
  CorrectReceiptCountCommand,
  void
> {
  constructor(
    private readonly receipts: ReceiptRepository,
    private readonly variants: VariantByBarcodeReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: CorrectReceiptCountCommand): Promise<void> {
    const { good, damaged } = command.counted;
    const sku = (await this.variants.skusByCode([command.sku])).get(command.sku);
    if (sku === undefined) {
      throw new UnknownReceivedSkuError(command.sku);
    }
    await mutateReceipt(
      { receipts: this.receipts, journal: this.journal, uow: this.uow },
      command.receiptId,
      RECEIPT_FACTS.countCorrected,
      (receipt) =>
        receipt.correctCount(sku, { good, damaged })
          ? { sku, goodPieces: good, damagedPieces: damaged }
          : null,
    );
  }
}
