import { instantToLocal } from "@lfd/contracts";
import type { RevenueClient } from "@lfd/backoffice-contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  ActivityFamiliesReading,
  ActivityFamilyCatalog,
} from "../../../../activity-families/index.js";
import { RevenueReportReader } from "../../../domain/ports/revenue-report.reader.js";
import type { RevenueActivityTally } from "../../../domain/revenue/revenue-activity.js";
import type { DaySpan, RevenuePeriods } from "../../../domain/revenue/revenue-periods.js";
import type { DeliveryFeeTally, RevenueTally } from "../../../domain/revenue/revenue-report.js";
import { GetRevenueReportHandler } from "../get-revenue-report.handler.js";
import { GetRevenueReportQuery } from "../get-revenue-report.query.js";

class FakeReader extends RevenueReportReader {
  readonly spans: DaySpan[] = [];
  readonly periods: RevenuePeriods[] = [];
  tallies(span: DaySpan): Promise<readonly RevenueTally[]> {
    this.spans.push(span);
    return Promise.resolve([]);
  }
  deliveryFees(): Promise<readonly DeliveryFeeTally[]> {
    return Promise.resolve([]);
  }
  activityTallies(periods: RevenuePeriods): Promise<readonly RevenueActivityTally[]> {
    this.periods.push(periods);
    return Promise.resolve([
      { period: "current", nafCode: "56.10A", orders: 2, revenueHtCents: 3_000 },
      { period: "previous", nafCode: "", orders: 1, revenueHtCents: 500 },
    ]);
  }
  topClients(span: DaySpan): Promise<readonly RevenueClient[]> {
    this.spans.push(span);
    return Promise.resolve([]);
  }
}

class OneFamily extends ActivityFamiliesReading {
  catalog(): Promise<ActivityFamilyCatalog> {
    return Promise.resolve(
      ActivityFamilyCatalog.rehydrate([
        { id: "restaurant", label: "Restauration", prefixes: ["561"] },
      ]),
    );
  }
}

describe("GetRevenueReportHandler", () => {
  it("lit les deux périodes en une fois, et les clients de la période seule, au jour de Paris", async () => {
    const reader = new FakeReader();
    // 23 h 30 UTC : déjà le lendemain à Paris.
    const now = new Date("2026-12-10T23:30:00.000Z");
    const view = await new GetRevenueReportHandler(
      reader,
      new FixedClock(now),
      new OneFamily(),
    ).execute(new GetRevenueReportQuery("month"));
    expect(instantToLocal(now).day).toBe("2026-12-11");
    expect(reader.spans).toEqual([
      { from: "2026-11-01", to: "2026-12-11" },
      { from: "2026-12-01", to: "2026-12-11" },
    ]);
    expect(view.current.orders).toBe(0);
  });

  it("replie le CA pro par code NAF dans les familles du réglage, sur les deux périodes", async () => {
    const reader = new FakeReader();
    const view = await new GetRevenueReportHandler(
      reader,
      new FixedClock(new Date("2026-12-10T10:00:00.000Z")),
      new OneFamily(),
    ).execute(new GetRevenueReportQuery("month"));
    expect(reader.periods).toHaveLength(1);
    expect(view.byActivity).toEqual([
      {
        key: "restaurant",
        label: "Restauration",
        orders: 2,
        revenueHtCents: 3_000,
        previousRevenueHtCents: 0,
      },
      {
        key: "other",
        label: "Autre activité",
        orders: 0,
        revenueHtCents: 0,
        previousRevenueHtCents: 0,
      },
      {
        key: "unknown",
        label: "Activité non renseignée",
        orders: 0,
        revenueHtCents: 0,
        previousRevenueHtCents: 500,
      },
    ]);
  });
});
