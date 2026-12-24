import type { BasketClientele } from "@lfd/backoffice-contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { BasketReader } from "../../../domain/ports/basket.reader.js";
import type { DaySpan } from "../../../domain/revenue/revenue-periods.js";
import { GetBasketReportHandler } from "../get-basket-report.handler.js";
import { GetBasketReportQuery } from "../get-basket-report.query.js";
import { GetBasketTrendHandler } from "../get-basket-trend.handler.js";
import { GetBasketTrendQuery } from "../get-basket-trend.query.js";

class FakeReader extends BasketReader {
  readonly asked: [string, readonly DaySpan[], BasketClientele | null][] = [];
  figures(spans: readonly DaySpan[], clientele: BasketClientele | null) {
    this.asked.push(["figures", spans, clientele]);
    return Promise.resolve([]);
  }
  familyLines(spans: readonly DaySpan[], clientele: BasketClientele | null) {
    this.asked.push(["familyLines", spans, clientele]);
    return Promise.resolve([]);
  }
  productLines(spans: readonly DaySpan[], clientele: BasketClientele | null) {
    this.asked.push(["productLines", spans, clientele]);
    return Promise.resolve([]);
  }
}

// 23 h 30 UTC : déjà le vendredi 11 à Paris.
const clock = new FixedClock(new Date("2026-12-10T23:30:00.000Z"));

it("la période lit les fenêtres du chiffre d'affaires, au jour de Paris, et la clientèle", async () => {
  const reader = new FakeReader();
  const view = await new GetBasketReportHandler(reader, clock).execute(
    new GetBasketReportQuery("month", undefined, "pro"),
  );
  const spans = [
    { from: "2026-12-01", to: "2026-12-11" },
    { from: "2026-11-01", to: "2026-11-11" },
  ];
  expect(reader.asked).toEqual([
    ["figures", spans, "pro"],
    ["productLines", spans, "pro"],
  ]);
  expect(view.current).toMatchObject({ ...spans[0], averageHtCents: null });
});

it("l'évolution lit huit semaines du lundi, la dernière arrêtée à aujourd'hui", async () => {
  const reader = new FakeReader();
  const view = await new GetBasketTrendHandler(reader, clock).execute(
    new GetBasketTrendQuery("week", null),
  );
  expect(reader.asked.map(([name, , clientele]) => [name, clientele])).toEqual([
    ["figures", null],
    ["familyLines", null],
  ]);
  expect(view.points).toHaveLength(8);
  expect(view.points.at(-1)).toMatchObject({ from: "2026-12-07", to: "2026-12-11" });
});
