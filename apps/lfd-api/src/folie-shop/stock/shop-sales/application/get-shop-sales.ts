import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VariantClassificationReader } from "../../../catalogue/channels/index.js";
import { ShopSalesNotFoundError } from "../domain/errors/shop-sales-errors.js";
import { ShopSalesReader } from "../domain/ports/shop-sales.reader.js";
import { namedShopSales, type NamedShopSalesDetail } from "./shop-sales-view.js";

export class GetShopSalesQuery {
  constructor(readonly shopSalesId: string) {}
}

/** Un lot de ventes : ce qui est sorti, ce qui manquait, et les promesses relâchées. */
@QueryHandler(GetShopSalesQuery)
export class GetShopSalesHandler implements IQueryHandler<GetShopSalesQuery, NamedShopSalesDetail> {
  constructor(
    private readonly sales: ShopSalesReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ shopSalesId }: GetShopSalesQuery): Promise<NamedShopSalesDetail> {
    const detail = await this.sales.one(shopSalesId);
    const [named] = detail === null ? [] : await namedShopSales(this.catalogue, [detail]);
    if (named === undefined) {
      throw new ShopSalesNotFoundError(shopSalesId);
    }
    return named;
  }
}
