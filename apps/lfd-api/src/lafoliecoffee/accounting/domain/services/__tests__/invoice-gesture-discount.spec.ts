import { gesturePriceDiscountOf } from "../invoice-gesture-discount.js";

/** La remise de ligne d'un article à geste commercial (`plan-geste-commercial.md`, § 5). */

const HALF = {
  mode: "percent" as const,
  value: 5_000,
  chainUnitMillicents: 81_840,
  reasonCode: "damaged_goods",
};

describe("gesturePriceDiscountOf", () => {
  it("avec une promotion : le brut d'avant elle, puis la promotion et le geste", () => {
    expect(
      gesturePriceDiscountOf({ grossUnitPriceMillicents: 93_000, labels: ["Printemps"] }, HALF),
    ).toEqual({
      grossUnitPriceMillicents: 93_000,
      labels: ["Printemps -12 %", "Geste commercial -50 %"],
    });
  });

  it("sans promotion : le brut est le prix d'avant le geste", () => {
    expect(gesturePriceDiscountOf(null, HALF)).toEqual({
      grossUnitPriceMillicents: 81_840,
      labels: ["Geste commercial -50 %"],
    });
  });
});
