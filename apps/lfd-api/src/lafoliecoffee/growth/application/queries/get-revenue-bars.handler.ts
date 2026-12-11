import { instantToLocal } from "@lfd/contracts";
import type { RevenueBarsView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { RevenueReportReader } from "../../domain/ports/revenue-report.reader.js";
import { barSpansOf, revenueBarsOf } from "../../domain/revenue/revenue-bars.js";
import { GetRevenueBarsQuery } from "./get-revenue-bars.query.js";

/** Lit les mêmes cases que le rapport : une barre et un total ne peuvent pas se contredire. */
@QueryHandler(GetRevenueBarsQuery)
export class GetRevenueBarsHandler implements IQueryHandler<GetRevenueBarsQuery, RevenueBarsView> {
  constructor(
    private readonly reader: RevenueReportReader,
    private readonly clock: Clock,
  ) {}

  async execute({ grain }: GetRevenueBarsQuery): Promise<RevenueBarsView> {
    const today = instantToLocal(this.clock.now()).day;
    const spans = barSpansOf(today, grain);
    const tallies = await this.reader.tallies({ from: spans[0]?.from ?? today, to: today });
    return { grain, bars: revenueBarsOf(spans, tallies) };
  }
}
