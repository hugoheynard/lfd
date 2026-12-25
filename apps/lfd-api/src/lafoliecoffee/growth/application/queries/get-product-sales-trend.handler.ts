import { instantToLocal } from "@lfd/contracts";
import type { ProductSalesTrendView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ProductSalesTrendReader } from "../../domain/ports/product-sales-trend.reader.js";
import { productSalesTrendOf } from "../../domain/product-sales/product-sales-trend.js";
import { barSpansOf } from "../../domain/revenue/revenue-bars.js";
import { GetProductSalesTrendQuery } from "./get-product-sales-trend.query.js";

/** Les mêmes semaines et les mêmes mois que le chiffre d'affaires en barres. */
@QueryHandler(GetProductSalesTrendQuery)
export class GetProductSalesTrendHandler implements IQueryHandler<
  GetProductSalesTrendQuery,
  ProductSalesTrendView
> {
  constructor(
    private readonly reader: ProductSalesTrendReader,
    private readonly clock: Clock,
  ) {}

  async execute({ grain, clientele }: GetProductSalesTrendQuery): Promise<ProductSalesTrendView> {
    const spans = barSpansOf(instantToLocal(this.clock.now()).day, grain);
    return productSalesTrendOf(grain, spans, await this.reader.spanTallies(spans, clientele));
  }
}
