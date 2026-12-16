import { forecastDemand, horizonWeeks } from "../purchase-need.js";

const demand = { perWeekMilli: 3_000, leadDays: 70, coverageWeeks: 4, seasonalityMilli: 1_000 };

describe("Ce qu'il faut d'un permanent", () => {
  it("vitesse × (délais + couverture)", () => {
    expect(forecastDemand(demand)).toBe(42);
  });

  it("un délai qui ne fait pas des semaines entières s'arrondit une seule fois, au-dessus", () => {
    // 3 × (10 + 28) ÷ 7 = 16,28…
    expect(forecastDemand({ ...demand, leadDays: 10 })).toBe(17);
    expect(forecastDemand({ ...demand, leadDays: 0 })).toBe(12);
  });

  it("sans fournisseur, la couverture seule", () => {
    expect(forecastDemand({ ...demand, leadDays: null })).toBe(12);
  });

  it("la saison multiplie, jusqu'à zéro", () => {
    expect(forecastDemand({ ...demand, seasonalityMilli: 1_500 })).toBe(63);
    expect(forecastDemand({ ...demand, seasonalityMilli: 0 })).toBe(0);
    expect(forecastDemand({ ...demand, perWeekMilli: 0 })).toBe(0);
  });

  it("l'horizon compte les semaines entamées, au moins une", () => {
    expect([horizonWeeks(70, 4), horizonWeeks(10, 4), horizonWeeks(null, 4)]).toEqual([14, 6, 4]);
    expect(horizonWeeks(0, 0)).toBe(1);
  });
});
