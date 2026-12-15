import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ReceiptNotFoundError } from "../domain/errors/receipt-errors.js";
import { ReceiptReader } from "../domain/ports/receipt.reader.js";
import { receiptView, type ReceiptView } from "./receipt-view.js";

export class GetReceiptQuery {
  constructor(readonly id: string) {}
}

/** Une réception : ses lignes, leur écart, et ce qui reste à traiter avant de valider. */
@QueryHandler(GetReceiptQuery)
export class GetReceiptHandler implements IQueryHandler<GetReceiptQuery, ReceiptView> {
  constructor(private readonly receipts: ReceiptReader) {}

  async execute({ id }: GetReceiptQuery): Promise<ReceiptView> {
    const state = await this.receipts.one(id);
    if (state === null) {
      throw new ReceiptNotFoundError(id);
    }
    return receiptView(state);
  }
}
