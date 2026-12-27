import { addDays, instantToLocal } from "@lfd/contracts";
import type { OrderRhythmView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ActivityFamiliesReading } from "../../../activity-families/index.js";
import { OrderRhythmTallyReader } from "../../domain/ports/order-rhythm-tally.reader.js";
import { orderRhythmOf } from "../../domain/rhythm/order-rhythm.js";
import { GetOrderRhythmQuery } from "./get-order-rhythm.query.js";

/** Lit les passations de la période et les familles, puis laisse le domaine compter. */
@QueryHandler(GetOrderRhythmQuery)
export class GetOrderRhythmHandler implements IQueryHandler<GetOrderRhythmQuery, OrderRhythmView> {
  constructor(
    private readonly reader: OrderRhythmTallyReader,
    private readonly activityFamilies: ActivityFamiliesReading,
    private readonly clock: Clock,
  ) {}

  async execute({ filters }: GetOrderRhythmQuery): Promise<OrderRhythmView> {
    const today = instantToLocal(this.clock.now()).day;
    const span = { from: addDays(today, 1 - Number(filters.period)), to: today };
    const [tallies, catalog] = await Promise.all([
      this.reader.placements(span, filters.source),
      this.activityFamilies.catalog(),
    ]);
    return orderRhythmOf(filters, span, tallies, catalog);
  }
}
