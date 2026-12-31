import { pricingQuantityOf, quantitiesByReference } from "../billable-lines.js";

describe("les quantités d'une ligne de catalogue", () => {
  it("cumule un article pris sur deux lignes, dans l'ordre de la première", () => {
    const quantities = quantitiesByReference([
      { reference: "B", quantityThousandths: 60_000 },
      { reference: "A", quantityThousandths: 1_000 },
      { reference: "B", quantityThousandths: 60_000 },
    ]);
    expect([...quantities]).toEqual([
      ["B", 120_000],
      ["A", 1_000],
    ]);
  });

  it("compte des pièces entières, et refuse une fraction", () => {
    expect(pricingQuantityOf(12_000, "piece")).toBe(12);
    expect(pricingQuantityOf(1_500, "piece")).toBeNull();
    expect(pricingQuantityOf(1, "piece")).toBeNull();
  });

  it("lit un millième de kilo comme un gramme", () => {
    expect(pricingQuantityOf(1_250, "weight")).toBe(1_250);
  });
});
