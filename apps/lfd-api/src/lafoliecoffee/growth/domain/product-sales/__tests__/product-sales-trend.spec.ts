import { OUTSIDE_CATALOGUE_LABEL } from "../product-sales-report.js";
import { productSalesTrendOf, type ProductSpanTally } from "../product-sales-trend.js";
import { productSearchWords } from "../product-search-words.js";

const SPANS = [
  { from: "2026-03-02", to: "2026-03-08" },
  { from: "2026-03-09", to: "2026-03-15" },
  { from: "2026-03-16", to: "2026-03-18" },
];

function tally(overrides: Partial<ProductSpanTally> & Pick<ProductSpanTally, "sku">) {
  return {
    span: 0,
    name: overrides.sku,
    familyId: "fam-vien",
    familyName: "Viennoiseries",
    revenueHtCents: 100,
    ...overrides,
  };
}

describe("productSalesTrendOf", () => {
  it("garde chaque pas à sa place, et une famille est la somme de ses produits", () => {
    const view = productSalesTrendOf("week", SPANS, [
      tally({ sku: "A", span: 0, revenueHtCents: 300 }),
      tally({ sku: "A", span: 2, revenueHtCents: 200 }),
      tally({ sku: "B", span: 2, revenueHtCents: 50 }),
      tally({ sku: "C", span: 1, familyId: null, familyName: null, revenueHtCents: 900 }),
    ]);
    expect(view.products.map((row) => [row.sku, row.revenueHtCents])).toEqual([
      ["C", [0, 900, 0]],
      ["A", [300, 0, 200]],
      ["B", [0, 0, 50]],
    ]);
    expect(view.families).toEqual([
      { familyId: null, name: OUTSIDE_CATALOGUE_LABEL, revenueHtCents: [0, 900, 0] },
      { familyId: "fam-vien", name: "Viennoiseries", revenueHtCents: [300, 0, 250] },
    ]);
  });

  it("nomme un produit d'après sa vente la plus récente", () => {
    const view = productSalesTrendOf("week", SPANS, [
      tally({ sku: "A", span: 2, name: "Croissant au beurre" }),
      tally({ sku: "A", span: 0, name: "Croissant" }),
    ]);
    expect(view.products.map((row) => row.name)).toEqual(["Croissant au beurre"]);
  });

  it("rend les pas sans aucune vente", () => {
    expect(productSalesTrendOf("month", SPANS, [])).toEqual({
      grain: "month",
      spans: SPANS,
      families: [],
      products: [],
    });
  });
});

describe("productSearchWords", () => {
  it("plie la casse et les accents, et sépare les mots", () => {
    expect(productSearchWords("  Pâté  EN croûte ")).toEqual(["pate", "en", "croute"]);
    expect(productSearchWords("   ")).toEqual([]);
  });
});
