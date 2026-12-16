import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VariantClassificationReader } from "../../../catalogue/channels/index.js";
import { KitOrderReader } from "../domain/ports/kit-order.reader.js";
import { kitOrderViews, type KitOrderView } from "./kit-order-view.js";

/** Au plus autant d'assemblages dans une liste : les plus récents. */
const LIST_LIMIT = 200;

export class ListKitOrdersQuery {}

@QueryHandler(ListKitOrdersQuery)
export class ListKitOrdersHandler implements IQueryHandler<
  ListKitOrdersQuery,
  readonly KitOrderView[]
> {
  constructor(
    private readonly orders: KitOrderReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute(): Promise<readonly KitOrderView[]> {
    return kitOrderViews(this.catalogue, await this.orders.list(LIST_LIMIT));
  }
}
