import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { AttachableItemsReader, type AttachableItem } from "../../channels/purchasing/index.js";
import { ReceiptNotFoundError } from "../domain/errors/receipt-errors.js";
import { ReceiptReader } from "../domain/ports/receipt.reader.js";

export class ListAttachableItemsQuery {
  constructor(
    readonly receiptId: string,
    readonly sku: string,
  ) {}
}

/** Les commandes auxquelles rattacher une pièce que le conteneur n'annonçait pas. */
@QueryHandler(ListAttachableItemsQuery)
export class ListAttachableItemsHandler implements IQueryHandler<
  ListAttachableItemsQuery,
  readonly AttachableItem[]
> {
  constructor(
    private readonly receipts: ReceiptReader,
    private readonly attachable: AttachableItemsReader,
  ) {}

  async execute({ receiptId, sku }: ListAttachableItemsQuery): Promise<readonly AttachableItem[]> {
    const receipt = await this.receipts.one(receiptId);
    if (receipt === null) {
      throw new ReceiptNotFoundError(receiptId);
    }
    return this.attachable.attachableOf(receipt.shipmentId, sku);
  }
}
