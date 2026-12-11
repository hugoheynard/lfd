import { addDays, weekdayOf } from "@lfd/contracts";
import type { RevenueGrain } from "@lfd/backoffice-contracts";

import { barSpansOf, revenueBarsOf } from "../revenue-bars.js";
import type { RevenueTally } from "../revenue-report.js";

const MONDAY = 1;

describe("barSpansOf", () => {
  it.each<[RevenueGrain, number]>([
    ["day", 31],
    ["week", 8],
    ["month", 12],
  ])("rend le compte de barres du pas %s, sans trou, jusqu'à aujourd'hui", (grain, count) => {
    const spans = barSpansOf("2026-12-11", grain);
    expect(spans).toHaveLength(count);
    expect(spans.at(-1)?.to).toBe("2026-12-11");
    spans.slice(1).forEach((span, index) => {
      expect(span.from).toBe(addDays(spans[index]?.to ?? "", 1));
    });
  });

  // Un lundi, un dimanche, un milieu de semaine : le dimanche finit la semaine.
  it.each(["2026-12-07", "2026-12-13", "2026-12-11"])(
    "commence les semaines le lundi (%s)",
    (today) => {
      const spans = barSpansOf(today, "week");
      expect(spans.every((span) => weekdayOf(span.from) === MONDAY)).toBe(true);
      expect(spans.at(-1)?.from).toBe("2026-12-07");
    },
  );

  it("passe l'année sur douze mois", () => {
    expect(barSpansOf("2027-02-10", "month")[0]).toEqual({ from: "2026-03-01", to: "2026-03-31" });
  });
});

describe("revenueBarsOf", () => {
  const tally = (over: Partial<RevenueTally>): RevenueTally => ({
    day: "2026-12-07",
    clientele: "pro",
    fulfillment: "pickup",
    orders: 1,
    revenueHtCents: 1_000,
    revenueTtcCents: 1_055,
    goodsHtCents: 1_000,
    ...over,
  });

  it("range aux bornes comprises, garde la barre vide, et la répartition redonne le total", () => {
    const [empty, full] = revenueBarsOf(
      [
        { from: "2026-11-30", to: "2026-12-06" },
        { from: "2026-12-07", to: "2026-12-11" },
      ],
      [
        tally({}),
        tally({ day: "2026-12-11", clientele: "public", revenueHtCents: 300 }),
        tally({ clientele: "unknown", revenueHtCents: 5 }),
      ],
    );
    expect(empty?.revenueHtCents).toBe(0);
    expect(full).toMatchObject({
      orders: 3,
      revenueHtCents: 1_305,
      byClienteleHtCents: { pro: 1_000, public: 300, unknown: 5 },
    });
  });
});
