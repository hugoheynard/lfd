import { instantToLocal } from "@lfd/contracts";
import type { ProductCompanionsView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { UnknownProductSkuError } from "../../domain/errors/product-trend-errors.js";
import { ProductCompanionsReader } from "../../domain/ports/product-companions.reader.js";
import { revenuePeriodsOf } from "../../domain/revenue/revenue-periods.js";
import { GetProductCompanionsQuery } from "./get-product-companions.query.js";

/** Au-delà, les articles ne se croisent plus que par hasard. */
const COMPANIONS_LIMIT = 10;

@QueryHandler(GetProductCompanionsQuery)
export class GetProductCompanionsHandler implements IQueryHandler<
  GetProductCompanionsQuery,
  ProductCompanionsView
> {
  constructor(
    private readonly reader: ProductCompanionsReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetProductCompanionsQuery): Promise<ProductCompanionsView> {
    const { sku, period, month, clientele } = query;
    const { current } = revenuePeriodsOf(instantToLocal(this.clock.now()).day, period, month);
    const [name, orders, companions] = await Promise.all([
      this.reader.nameOf(sku),
      this.reader.orders(sku, current, clientele),
      this.reader.companions(sku, current, clientele, COMPANIONS_LIMIT),
    ]);
    if (name === null) {
      throw new UnknownProductSkuError(sku);
    }
    return { sku, name, period, from: current.from, to: current.to, ...orders, companions };
  }
}
