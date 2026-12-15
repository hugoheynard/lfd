import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { PurchaseOrderStatus } from "../domain/entities/purchase-order.js";
import {
  PurchaseOrderReader,
  type PurchaseOrderSummary,
} from "../domain/ports/purchase-order.reader.js";

/** Les commandes d'un statut, la plus récente d'abord, sans prix. */
export class ListPurchaseOrdersQuery {
  constructor(readonly status: PurchaseOrderStatus) {}
}

@QueryHandler(ListPurchaseOrdersQuery)
export class ListPurchaseOrdersHandler implements IQueryHandler<
  ListPurchaseOrdersQuery,
  readonly PurchaseOrderSummary[]
> {
  constructor(private readonly reader: PurchaseOrderReader) {}

  execute(query: ListPurchaseOrdersQuery): Promise<readonly PurchaseOrderSummary[]> {
    return this.reader.list(query.status);
  }
}
