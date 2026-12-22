import { productTrendBarsOf, type ProductDayTally } from "../product-trend.js";

const day = (date: string, figures: Partial<ProductDayTally> = {}): ProductDayTally => ({
  day: date,
  orders: 1,
  pieces: 0,
  weightGrams: 0,
  revenueHtCents: 100,
  ...figures,
});

describe("productTrendBarsOf", () => {
  const spans = [
    { from: "2026-03-02", to: "2026-03-08" },
    { from: "2026-03-09", to: "2026-03-10" },
  ];

  it("additionne les jours de chaque barre, grammes et pièces séparés", () => {
    const bars = productTrendBarsOf(spans, [
      day("2026-03-02", { pieces: 4, revenueHtCents: 400 }),
      day("2026-03-08", { weightGrams: 1_250, revenueHtCents: 900 }),
      day("2026-03-10", { orders: 2, pieces: 3, revenueHtCents: 300 }),
    ]);
    expect(bars).toEqual([
      { ...spans[0], orders: 2, pieces: 4, weightGrams: 1_250, revenueHtCents: 1_300 },
      { ...spans[1], orders: 2, pieces: 3, weightGrams: 0, revenueHtCents: 300 },
    ]);
  });

  it("garde une barre sans vente, à zéro, et ignore un jour hors des barres", () => {
    const bars = productTrendBarsOf(spans, [day("2026-03-01"), day("2026-03-11")]);
    expect(bars.map((bar) => [bar.orders, bar.revenueHtCents])).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });
});
