import {
  matchesArticleSearch,
  pricingQuantityOf,
  quantitiesByReference,
} from "../billable-lines.js";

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

describe("la recherche d'un article", () => {
  const article = { name: "Pain au chocolat pâtissier", sku: "VIE-002-1" };

  it.each(["choco", "PATISSIER", "chocolat pain", "vie-002", "  pâti  "])(
    "trouve « %s »",
    (text) => {
      expect(matchesArticleSearch(article, text)).toBe(true);
    },
  );

  it("demande tous les mots", () => {
    expect(matchesArticleSearch(article, "pain raisin")).toBe(false);
  });
});
