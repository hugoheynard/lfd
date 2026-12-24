import { instantToLocal } from "@lfd/contracts";
import type { ProductSalesView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ProductSalesReader } from "../../domain/ports/product-sales.reader.js";
import { productSalesReportOf } from "../../domain/product-sales/product-sales-report.js";
import { revenuePeriodsOf } from "../../domain/revenue/revenue-periods.js";
import { GetProductSalesQuery } from "./get-product-sales.query.js";

/** Les périodes du chiffre d'affaires, au jour de Paris : quatre lectures, le domaine les assemble. */
@QueryHandler(GetProductSalesQuery)
export class GetProductSalesHandler implements IQueryHandler<
  GetProductSalesQuery,
  ProductSalesView
> {
  constructor(
    private readonly reader: ProductSalesReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetProductSalesQuery): Promise<ProductSalesView> {
    const today = instantToLocal(this.clock.now()).day;
    const periods = revenuePeriodsOf(today, query.period, query.month);
    const [tallies, goods, clients, soldBefore] = await Promise.all([
      this.reader.productTallies(periods, query.clientele),
      this.reader.goodsTallies(periods, query.clientele),
      this.reader.clientsTallies(periods.current, query.clientele),
      this.reader.soldBefore(periods.current.from, query.clientele),
    ]);
    return productSalesReportOf(query.period, periods, tallies, goods, {
      clients,
      soldBefore,
    });
  }
}
