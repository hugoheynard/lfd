import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PurchaseOrderNotFoundError } from "../domain/errors/purchase-order-errors.js";
import {
  PurchaseOrderReader,
  type PurchaseOrderView,
} from "../domain/ports/purchase-order.reader.js";

/** Une commande et ses lignes, sans prix ; 404 si elle n'existe pas. */
export class GetPurchaseOrderQuery {
  constructor(readonly orderId: string) {}
}

@QueryHandler(GetPurchaseOrderQuery)
export class GetPurchaseOrderHandler implements IQueryHandler<
  GetPurchaseOrderQuery,
  PurchaseOrderView
> {
  constructor(private readonly reader: PurchaseOrderReader) {}

  async execute(query: GetPurchaseOrderQuery): Promise<PurchaseOrderView> {
    const view = await this.reader.one(query.orderId);
    if (view === null) {
      throw new PurchaseOrderNotFoundError(query.orderId);
    }
    return view;
  }
}
