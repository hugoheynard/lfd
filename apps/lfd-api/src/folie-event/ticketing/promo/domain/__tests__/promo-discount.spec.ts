import { discountedUnitPriceCents, promoDiscountOf } from "../promo-discount.js";
import { InvalidPromoCodeError } from "../promo-errors.js";

describe("promoDiscountOf — une remise, en pourcentage OU en centimes", () => {
  it("rend l'une ou l'autre", () => {
    expect(promoDiscountOf(20, null)).toEqual({ kind: "percent", percent: 20 });
    expect(promoDiscountOf(null, 300)).toEqual({ kind: "amount", cents: 300 });
  });

  it.each([
    [null, null],
    [10, 300],
    [0, null],
    [101, null],
    [12.5, null],
    [null, 0],
    [null, -5],
    [null, 1.5],
  ])("refuse percentOff=%p, amountOffCents=%p", (percent, amount) => {
    expect(() => promoDiscountOf(percent, amount)).toThrow(InvalidPromoCodeError);
  });
});

describe("discountedUnitPriceCents — le prix d'une place après la remise (q9)", () => {
  it("arrondit la remise d'un pourcentage au centime inférieur", () => {
    // 15 % de 1999 = 299,85 → 299 de remise : la place paie 1700.
    expect(discountedUnitPriceCents(1999, null, { kind: "percent", percent: 15 })).toBe(1700);
    // 33 % de 1000 = 330 tout rond.
    expect(discountedUnitPriceCents(1000, null, { kind: "percent", percent: 33 })).toBe(670);
    // 1 % de 99 = 0,99 → aucune remise.
    expect(discountedUnitPriceCents(99, null, { kind: "percent", percent: 1 })).toBe(99);
  });

  it("retire des centimes tels quels", () => {
    expect(discountedUnitPriceCents(1500, null, { kind: "amount", cents: 300 })).toBe(1200);
  });

  it("ne descend jamais sous le plancher du tarif : le code y est ramené", () => {
    expect(discountedUnitPriceCents(1500, 1000, { kind: "percent", percent: 50 })).toBe(1000);
    expect(discountedUnitPriceCents(1500, 1000, { kind: "amount", cents: 400 })).toBe(1100);
    expect(discountedUnitPriceCents(1500, 1000, { kind: "amount", cents: 9000 })).toBe(1000);
  });

  it("sans plancher, ne descend jamais sous zéro", () => {
    expect(discountedUnitPriceCents(1500, null, { kind: "amount", cents: 9000 })).toBe(0);
    expect(discountedUnitPriceCents(1500, null, { kind: "percent", percent: 100 })).toBe(0);
  });
});
