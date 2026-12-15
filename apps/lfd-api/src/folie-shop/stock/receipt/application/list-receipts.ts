import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { ReceiptStatus } from "../domain/entities/receipt-state.js";
import { ReceiptReader, type ReceiptSummary } from "../domain/ports/receipt.reader.js";

export class ListReceiptsQuery {
  constructor(readonly status: ReceiptStatus) {}
}

@QueryHandler(ListReceiptsQuery)
export class ListReceiptsHandler implements IQueryHandler<
  ListReceiptsQuery,
  readonly ReceiptSummary[]
> {
  constructor(private readonly receipts: ReceiptReader) {}

  execute({ status }: ListReceiptsQuery): Promise<readonly ReceiptSummary[]> {
    return this.receipts.list(status);
  }
}
