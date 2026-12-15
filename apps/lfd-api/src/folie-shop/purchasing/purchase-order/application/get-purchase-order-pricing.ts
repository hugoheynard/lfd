import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PurchaseOrderNotFoundError } from "../domain/errors/purchase-order-errors.js";
import {
  PurchaseOrderPricingReader,
  type PurchaseOrderPricingView,
} from "../domain/ports/purchase-order-pricing.reader.js";

/** Les prix d'une commande dans sa devise ; 404 si elle n'existe pas. Sous le droit de la valeur. */
export class GetPurchaseOrderPricingQuery {
  constructor(readonly orderId: string) {}
}

@QueryHandler(GetPurchaseOrderPricingQuery)
export class GetPurchaseOrderPricingHandler implements IQueryHandler<
  GetPurchaseOrderPricingQuery,
  PurchaseOrderPricingView
> {
  constructor(private readonly reader: PurchaseOrderPricingReader) {}

  async execute(query: GetPurchaseOrderPricingQuery): Promise<PurchaseOrderPricingView> {
    const view = await this.reader.pricingOf(query.orderId);
    if (view === null) {
      throw new PurchaseOrderNotFoundError(query.orderId);
    }
    return view;
  }
}
