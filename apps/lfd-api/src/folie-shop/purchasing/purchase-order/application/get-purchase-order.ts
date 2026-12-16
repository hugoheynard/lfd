import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type WithLabelled,
} from "../../../catalogue/channels/index.js";
import { PurchaseOrderNotFoundError } from "../domain/errors/purchase-order-errors.js";
import {
  PurchaseOrderReader,
  type PurchaseOrderLineView,
  type PurchaseOrderView,
} from "../domain/ports/purchase-order.reader.js";

/** Une commande, chaque article de ses lignes nommé. */
export type NamedPurchaseOrderView = Omit<PurchaseOrderView, "lines"> & {
  readonly lines: readonly WithLabelled<PurchaseOrderLineView, "items">[];
};

/** Une commande et ses lignes, sans prix ; 404 si elle n'existe pas. */
export class GetPurchaseOrderQuery {
  constructor(readonly orderId: string) {}
}

@QueryHandler(GetPurchaseOrderQuery)
export class GetPurchaseOrderHandler implements IQueryHandler<
  GetPurchaseOrderQuery,
  NamedPurchaseOrderView
> {
  constructor(
    private readonly reader: PurchaseOrderReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute(query: GetPurchaseOrderQuery): Promise<NamedPurchaseOrderView> {
    const view = await this.reader.one(query.orderId);
    if (view === null) {
      throw new PurchaseOrderNotFoundError(query.orderId);
    }
    const label = await articleLabeller(
      this.catalogue,
      view.lines.flatMap(({ items }) => items),
    );
    return {
      ...view,
      lines: view.lines.map((line) => ({ ...line, items: line.items.map(label) })),
    };
  }
}
