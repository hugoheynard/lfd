import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ShopSalesNotFoundError } from "../domain/errors/shop-sales-errors.js";
import { ShopSalesReader, type ShopSalesDetail } from "../domain/ports/shop-sales.reader.js";

export class GetShopSalesQuery {
  constructor(readonly shopSalesId: string) {}
}

/** Un lot de ventes : ce qui est sorti, ce qui manquait, et les promesses relâchées. */
@QueryHandler(GetShopSalesQuery)
export class GetShopSalesHandler implements IQueryHandler<GetShopSalesQuery, ShopSalesDetail> {
  constructor(private readonly sales: ShopSalesReader) {}

  async execute({ shopSalesId }: GetShopSalesQuery): Promise<ShopSalesDetail> {
    const detail = await this.sales.one(shopSalesId);
    if (detail === null) {
      throw new ShopSalesNotFoundError(shopSalesId);
    }
    return detail;
  }
}
