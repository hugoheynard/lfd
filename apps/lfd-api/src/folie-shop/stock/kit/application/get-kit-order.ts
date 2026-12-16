import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VariantClassificationReader } from "../../../catalogue/channels/index.js";
import { KitOrderNotFoundError } from "../domain/errors/kit-order-errors.js";
import { KitOrderReader } from "../domain/ports/kit-order.reader.js";
import { kitOrderViews, type KitOrderView } from "./kit-order-view.js";

export class GetKitOrderQuery {
  constructor(readonly orderId: string) {}
}

/** Un assemblage et ses pièces ; 404 s'il n'existe pas. */
@QueryHandler(GetKitOrderQuery)
export class GetKitOrderHandler implements IQueryHandler<GetKitOrderQuery, KitOrderView> {
  constructor(
    private readonly orders: KitOrderReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ orderId }: GetKitOrderQuery): Promise<KitOrderView> {
    const order = await this.orders.one(orderId);
    const [view] = order === null ? [] : await kitOrderViews(this.catalogue, [order]);
    if (view === undefined) {
      throw new KitOrderNotFoundError(orderId);
    }
    return view;
  }
}
