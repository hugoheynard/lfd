import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { articleLabeller, VariantClassificationReader } from "../../../catalogue/channels/index.js";
import { ShopSalesReader } from "../domain/ports/shop-sales.reader.js";
import type { NamedShopSalesDetail } from "./get-shop-sales.js";

/** Au plus autant de lots dans une liste : les jours les plus récents. */
const LIST_LIMIT = 200;

export class ListShopSalesQuery {
  /** @param shopId `null` : toutes les boutiques. */
  constructor(readonly shopId: string | null) {}
}

@QueryHandler(ListShopSalesQuery)
export class ListShopSalesHandler implements IQueryHandler<
  ListShopSalesQuery,
  readonly NamedShopSalesDetail[]
> {
  constructor(
    private readonly sales: ShopSalesReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ shopId }: ListShopSalesQuery): Promise<readonly NamedShopSalesDetail[]> {
    const found = await this.sales.list(shopId, LIST_LIMIT);
    const label = await articleLabeller(
      this.catalogue,
      found.flatMap(({ lines }) => lines),
    );
    return found.map((detail) => ({ ...detail, lines: detail.lines.map(label) }));
  }
}
