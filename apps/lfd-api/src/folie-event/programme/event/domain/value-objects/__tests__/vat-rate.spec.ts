import { InvalidVatRateError } from "../../errors/pricing-errors.js";
import { sameVatRate, VatRate } from "../vat-rate.js";

describe("VatRate — un taux de TVA à deux décimales, jamais un flottant de calcul", () => {
  it.each([0, 2.1, 5.5, 10, 20, 100])("admet %p %", (percent) => {
    expect(VatRate.of(percent, "Événement").percent).toBe(percent);
  });

  it("se tient en centièmes de point entiers", () => {
    expect(VatRate.of(5.5, "Événement").inHundredths).toBe(550);
    // 0,29 × 100 vaut 28,999… en flottant : le taux reste 29 centièmes.
    expect(VatRate.of(0.29, "Événement").inHundredths).toBe(29);
  });

  it.each([-1, 100.01, 5.555, Number.NaN, Number.POSITIVE_INFINITY])("refuse %p", (percent) => {
    expect(() => VatRate.of(percent, "Tarif « Plein »")).toThrow(InvalidVatRateError);
  });

  it("nomme ce qui porte le taux dans son refus", () => {
    expect(() => VatRate.of(120, "Tarif « Plein »")).toThrow(/Tarif « Plein »/u);
  });

  it("laisse un taux facultatif vide", () => {
    expect(VatRate.optional(null, "Événement")).toBeNull();
  });

  it("se compare par sa valeur et se dit en français", () => {
    expect(sameVatRate(VatRate.of(5.5, "a"), VatRate.of(5.5, "b"))).toBe(true);
    expect(sameVatRate(VatRate.of(5.5, "a"), null)).toBe(false);
    expect(sameVatRate(null, null)).toBe(true);
    expect(VatRate.of(5.5, "a").toString()).toBe("5,5 %");
  });
});
