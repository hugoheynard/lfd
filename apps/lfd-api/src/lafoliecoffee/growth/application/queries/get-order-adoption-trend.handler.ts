import { instantToLocal } from "@lfd/contracts";
import type { OrderAdoptionTrendView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { orderAdoptionTrendOf } from "../../domain/adoption/order-adoption-trend.js";
import { OrderAdoptionReader } from "../../domain/ports/order-adoption.reader.js";
import { barSpansOf } from "../../domain/revenue/revenue-bars.js";
import { GetOrderAdoptionTrendQuery } from "./get-order-adoption-trend.query.js";

/** Assez pour savoir qui appeler, assez peu pour se lire d'un coup d'œil. */
const TOP_ACCOUNTS = 10;

/** Les barres du chiffre d'affaires : les deux vues d'Analytics se lisent côte à côte. */
@QueryHandler(GetOrderAdoptionTrendQuery)
export class GetOrderAdoptionTrendHandler implements IQueryHandler<
  GetOrderAdoptionTrendQuery,
  OrderAdoptionTrendView
> {
  constructor(
    private readonly reader: OrderAdoptionReader,
    private readonly clock: Clock,
  ) {}

  async execute({ grain }: GetOrderAdoptionTrendQuery): Promise<OrderAdoptionTrendView> {
    const today = instantToLocal(this.clock.now()).day;
    const spans = barSpansOf(today, grain);
    const whole = { from: spans[0]?.from ?? today, to: today };
    const [tallies, accounts] = await Promise.all([
      this.reader.dayTallies(whole),
      this.reader.topTeamAccounts(whole, TOP_ACCOUNTS),
    ]);
    return orderAdoptionTrendOf(grain, spans, tallies, accounts);
  }
}
