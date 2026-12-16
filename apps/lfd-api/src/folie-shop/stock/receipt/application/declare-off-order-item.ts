import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { refuseVirtualKits } from "../../kit/application/virtual-kit-guard.js";
import { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import { RECEIPT_FACTS } from "../domain/receipt-facts.js";
import { mutateReceipt } from "./receipt-support.js";

export class DeclareOffOrderItemCommand {
  constructor(
    readonly receiptId: string,
    readonly sku: string,
  ) {}
}

/**
 * Déclare hors commande une pièce que le conteneur n'annonçait pas
 * (`plan-stock.md`, § 5.6) : elle entre au coût moyen du SKU, au dernier
 * connu, ou à zéro s'il n'en a jamais eu.
 */
@CommandHandler(DeclareOffOrderItemCommand)
export class DeclareOffOrderItemHandler implements ICommandHandler<
  DeclareOffOrderItemCommand,
  void
> {
  constructor(
    private readonly receipts: ReceiptRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly kits: VirtualKitsReader,
  ) {}

  execute(command: DeclareOffOrderItemCommand): Promise<void> {
    return mutateReceipt(
      { receipts: this.receipts, journal: this.journal, uow: this.uow },
      command.receiptId,
      RECEIPT_FACTS.itemOffOrder,
      async (receipt) => {
        await refuseVirtualKits(this.kits, [command.sku], "received");
        return receipt.declareOffOrder(command.sku) ? { sku: command.sku } : null;
      },
    );
  }
}
