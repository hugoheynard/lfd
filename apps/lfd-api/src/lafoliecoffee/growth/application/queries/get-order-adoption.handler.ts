import { instantToLocal } from "@lfd/contracts";
import type { OrderAdoptionView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { orderAdoptionOf } from "../../domain/adoption/order-adoption.js";
import { OrderAdoptionReader } from "../../domain/ports/order-adoption.reader.js";
import { revenuePeriodsOf } from "../../domain/revenue/revenue-periods.js";
import { GetOrderAdoptionQuery } from "./get-order-adoption.query.js";

/** Les périodes du chiffre d'affaires : deux vues d'Analytics se lisent côte à côte. */
@QueryHandler(GetOrderAdoptionQuery)
export class GetOrderAdoptionHandler implements IQueryHandler<
  GetOrderAdoptionQuery,
  OrderAdoptionView
> {
  constructor(
    private readonly reader: OrderAdoptionReader,
    private readonly clock: Clock,
  ) {}

  async execute({ period }: GetOrderAdoptionQuery): Promise<OrderAdoptionView> {
    const periods = revenuePeriodsOf(instantToLocal(this.clock.now()).day, period);
    return orderAdoptionOf(period, periods, await this.reader.tallies(periods));
  }
}
