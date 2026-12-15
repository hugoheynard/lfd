import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type WithLabelled,
} from "../../../catalogue/channels/index.js";
import { ShopSalesNotFoundError } from "../domain/errors/shop-sales-errors.js";
import { ShopSalesReader, type ShopSalesDetail } from "../domain/ports/shop-sales.reader.js";

export class GetShopSalesQuery {
  constructor(readonly shopSalesId: string) {}
}

/** ShopSalesDetail, chaque article nommé. */
export type NamedShopSalesDetail = WithLabelled<ShopSalesDetail, "lines">;

/** Un lot de ventes : ce qui est sorti, ce qui manquait, et les promesses relâchées. */
@QueryHandler(GetShopSalesQuery)
export class GetShopSalesHandler implements IQueryHandler<GetShopSalesQuery, NamedShopSalesDetail> {
  constructor(
    private readonly sales: ShopSalesReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ shopSalesId }: GetShopSalesQuery): Promise<NamedShopSalesDetail> {
    const detail = await this.sales.one(shopSalesId);
    if (detail === null) {
      throw new ShopSalesNotFoundError(shopSalesId);
    }
    const label = await articleLabeller(this.catalogue, detail.lines);
    return { ...detail, lines: detail.lines.map(label) };
  }
}
