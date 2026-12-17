import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { AdoptionTally } from "../../../domain/adoption/order-adoption.js";
import type {
  AdoptionAccountTally,
  AdoptionDayTally,
} from "../../../domain/adoption/order-adoption-trend.js";
import { OrderAdoptionReader } from "../../../domain/ports/order-adoption.reader.js";
import type { RevenuePeriods } from "../../../domain/revenue/revenue-periods.js";
import { GetOrderAdoptionHandler } from "../get-order-adoption.handler.js";
import { GetOrderAdoptionQuery } from "../get-order-adoption.query.js";

class FakeReader extends OrderAdoptionReader {
  readonly asked: RevenuePeriods[] = [];

  tallies(periods: RevenuePeriods): Promise<readonly AdoptionTally[]> {
    this.asked.push(periods);
    return Promise.resolve([]);
  }

  dayTallies(): Promise<readonly AdoptionDayTally[]> {
    return Promise.reject(new Error("la période ne lit pas l'évolution"));
  }

  topTeamAccounts(): Promise<readonly AdoptionAccountTally[]> {
    return Promise.reject(new Error("la période ne lit pas les comptes"));
  }
}

describe("GetOrderAdoptionHandler", () => {
  it("lit le mois en cours et les mêmes jours du mois d'avant, au jour de Paris", async () => {
    const reader = new FakeReader();
    // 23 h 30 UTC : déjà le lendemain à Paris.
    const clock = new FixedClock(new Date("2026-12-10T23:30:00.000Z"));
    const view = await new GetOrderAdoptionHandler(reader, clock).execute(
      new GetOrderAdoptionQuery("month"),
    );
    const periods = {
      current: { from: "2026-12-01", to: "2026-12-11" },
      previous: { from: "2026-11-01", to: "2026-11-11" },
    };
    expect(reader.asked).toEqual([periods]);
    expect(view).toMatchObject({ period: "month", ...periods });
    expect(view.byHorizon).toHaveLength(3);
  });
});
