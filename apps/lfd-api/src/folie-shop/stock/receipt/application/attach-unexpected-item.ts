import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { AttachableItemsReader } from "../../channels/purchasing/index.js";
import { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import { RECEIPT_FACTS } from "../domain/receipt-facts.js";
import { mutateReceipt } from "./receipt-support.js";

export class AttachUnexpectedItemCommand {
  constructor(
    readonly receiptId: string,
    readonly sku: string,
    readonly orderItemId: string,
  ) {}
}

/**
 * Rattache une pièce que le conteneur n'annonçait pas à une commande passée
 * du même fournisseur (`plan-stock.md`, § 5.6) : elle en prend le prix, et le
 * reçu ira à cette commande.
 */
@CommandHandler(AttachUnexpectedItemCommand)
export class AttachUnexpectedItemHandler implements ICommandHandler<
  AttachUnexpectedItemCommand,
  void
> {
  constructor(
    private readonly receipts: ReceiptRepository,
    private readonly attachable: AttachableItemsReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
  ) {}

  execute(command: AttachUnexpectedItemCommand): Promise<void> {
    const { sku, orderItemId } = command;
    return mutateReceipt(
      { receipts: this.receipts, journal: this.journal, uow: this.uow },
      command.receiptId,
      RECEIPT_FACTS.itemAttached,
      async (receipt) => {
        const items = await this.attachable.attachableOf(receipt.shipmentId, sku);
        const item = items.find((candidate) => candidate.orderItemId === orderItemId);
        return receipt.attach(sku, item, this.ids.next())
          ? { sku, orderItemId, orderReference: item?.orderReference }
          : null;
      },
    );
  }
}
