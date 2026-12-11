import { instantToLocal } from "@lfd/contracts";
import type { RevenueClient } from "@lfd/backoffice-contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { RevenueReportReader } from "../../../domain/ports/revenue-report.reader.js";
import type { DaySpan } from "../../../domain/revenue/revenue-periods.js";
import type { DeliveryFeeTally, RevenueTally } from "../../../domain/revenue/revenue-report.js";
import { GetRevenueReportHandler } from "../get-revenue-report.handler.js";
import { GetRevenueReportQuery } from "../get-revenue-report.query.js";

class FakeReader extends RevenueReportReader {
  readonly spans: DaySpan[] = [];
  tallies(span: DaySpan): Promise<readonly RevenueTally[]> {
    this.spans.push(span);
    return Promise.resolve([]);
  }
  deliveryFees(): Promise<readonly DeliveryFeeTally[]> {
    return Promise.resolve([]);
  }
  topClients(span: DaySpan): Promise<readonly RevenueClient[]> {
    this.spans.push(span);
    return Promise.resolve([]);
  }
}

describe("GetRevenueReportHandler", () => {
  it("lit les deux périodes en une fois, et les clients de la période seule, au jour de Paris", async () => {
    const reader = new FakeReader();
    // 23 h 30 UTC : déjà le lendemain à Paris.
    const now = new Date("2026-12-10T23:30:00.000Z");
    const view = await new GetRevenueReportHandler(reader, new FixedClock(now)).execute(
      new GetRevenueReportQuery("month"),
    );
    expect(instantToLocal(now).day).toBe("2026-12-11");
    expect(reader.spans).toEqual([
      { from: "2026-11-01", to: "2026-12-11" },
      { from: "2026-12-01", to: "2026-12-11" },
    ]);
    expect(view.current.orders).toBe(0);
  });
});
