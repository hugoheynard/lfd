import { instantToLocal } from "@lfd/contracts";
import type { ProductTrendView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { UnknownProductSkuError } from "../../domain/errors/product-trend-errors.js";
import { ProductTrendReader } from "../../domain/ports/product-trend.reader.js";
import { productTrendBarsOf } from "../../domain/product-trend/product-trend.js";
import { barSpansOf } from "../../domain/revenue/revenue-bars.js";
import { GetProductTrendQuery } from "./get-product-trend.query.js";

/** Les barres du chiffre d'affaires, pour un produit : les deux vues se lisent côte à côte. */
@QueryHandler(GetProductTrendQuery)
export class GetProductTrendHandler implements IQueryHandler<
  GetProductTrendQuery,
  ProductTrendView
> {
  constructor(
    private readonly reader: ProductTrendReader,
    private readonly clock: Clock,
  ) {}

  async execute({ sku, grain, clientele }: GetProductTrendQuery): Promise<ProductTrendView> {
    const today = instantToLocal(this.clock.now()).day;
    const spans = barSpansOf(today, grain);
    const [name, tallies] = await Promise.all([
      this.reader.nameOf(sku),
      this.reader.dayTallies(sku, { from: spans[0]?.from ?? today, to: today }, clientele),
    ]);
    if (name === null) {
      throw new UnknownProductSkuError(sku);
    }
    return { sku, name, grain, bars: productTrendBarsOf(spans, tallies) };
  }
}
