import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ShopSalesReader, type ShopSalesDetail } from "../domain/ports/shop-sales.reader.js";

/** Au plus autant de lots dans une liste : les jours les plus récents. */
const LIST_LIMIT = 200;

export class ListShopSalesQuery {
  /** @param shopId `null` : toutes les boutiques. */
  constructor(readonly shopId: string | null) {}
}

@QueryHandler(ListShopSalesQuery)
export class ListShopSalesHandler implements IQueryHandler<
  ListShopSalesQuery,
  readonly ShopSalesDetail[]
> {
  constructor(private readonly sales: ShopSalesReader) {}

  execute({ shopId }: ListShopSalesQuery): Promise<readonly ShopSalesDetail[]> {
    return this.sales.list(shopId, LIST_LIMIT);
  }
}
