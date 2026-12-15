import { instantToLocal } from "@lfd/contracts";
import type { RevenueReportView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ActivityFamiliesReading } from "../../../activity-families/index.js";
import { RevenueReportReader } from "../../domain/ports/revenue-report.reader.js";
import { revenueByActivity } from "../../domain/revenue/revenue-activity.js";
import { revenuePeriodsOf } from "../../domain/revenue/revenue-periods.js";
import { revenueReportOf } from "../../domain/revenue/revenue-report.js";
import { GetRevenueReportQuery } from "./get-revenue-report.query.js";

const TOP_CLIENTS = 10;

/** Les deux périodes se touchent ou presque : une seule lecture les couvre, le domaine les sépare. */
@QueryHandler(GetRevenueReportQuery)
export class GetRevenueReportHandler implements IQueryHandler<
  GetRevenueReportQuery,
  RevenueReportView
> {
  constructor(
    private readonly reader: RevenueReportReader,
    private readonly clock: Clock,
    private readonly activityFamilies: ActivityFamiliesReading,
  ) {}

  async execute(query: GetRevenueReportQuery): Promise<RevenueReportView> {
    const today = instantToLocal(this.clock.now()).day;
    const periods = revenuePeriodsOf(today, query.period, query.month);
    const [tallies, deliveryFees, topClients, activityTallies, catalog] = await Promise.all([
      this.reader.tallies({ from: periods.previous.from, to: periods.current.to }),
      this.reader.deliveryFees(periods),
      this.reader.topClients(periods.current, TOP_CLIENTS),
      this.reader.activityTallies(periods),
      this.activityFamilies.catalog(),
    ]);
    return revenueReportOf(
      query.period,
      periods,
      tallies,
      deliveryFees,
      topClients,
      revenueByActivity(catalog, activityTallies),
    );
  }
}
