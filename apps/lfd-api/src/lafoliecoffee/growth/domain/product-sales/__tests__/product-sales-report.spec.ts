import {
  OUTSIDE_CATALOGUE_LABEL,
  productSalesReportOf,
  type ProductSalesTally,
} from "../product-sales-report.js";

const PERIODS = {
  current: { from: "2026-03-01", to: "2026-03-31" },
  previous: { from: "2026-02-01", to: "2026-02-28" },
};

function tally(
  overrides: Partial<ProductSalesTally> & Pick<ProductSalesTally, "sku">,
): ProductSalesTally {
  return {
    period: "current",
    name: overrides.sku,
    familyId: "fam-vien",
    familyName: "Viennoiseries",
    orders: 1,
    pieces: 0,
    weightGrams: 0,
    revenueHtCents: 0,
    ...overrides,
  };
}

describe("productSalesReportOf", () => {
  it("classe par HT de la période, met la précédente en regard, et garde un produit qui ne se vend plus", () => {
    const view = productSalesReportOf(
      "month",
      PERIODS,
      [
        tally({ sku: "VIE-001-1", name: "Croissant", pieces: 12, revenueHtCents: 1_200 }),
        tally({
          sku: "VIE-001-1",
          period: "previous",
          name: "Croissant (ancien)",
          pieces: 4,
          revenueHtCents: 400,
        }),
        tally({
          sku: "PAI-001-1",
          familyId: "fam-pains",
          familyName: "Pains",
          pieces: 30,
          revenueHtCents: 3_000,
        }),
        tally({ sku: "VIE-002-1", period: "previous", revenueHtCents: 900, pieces: 9 }),
      ],
      [],
    );
    expect(view.products.map((row) => row.sku)).toEqual(["PAI-001-1", "VIE-001-1", "VIE-002-1"]);
    expect(view.products[1]).toMatchObject({
      name: "Croissant",
      pieces: 12,
      revenueHtCents: 1_200,
      previous: { orders: 1, pieces: 4, weightGrams: 0, revenueHtCents: 400 },
    });
    expect(view.products[2]).toMatchObject({
      orders: 0,
      revenueHtCents: 0,
      previous: { revenueHtCents: 900 },
    });
  });

  it("garde les grammes à part des pièces", () => {
    const view = productSalesReportOf(
      "30",
      PERIODS,
      [tally({ sku: "VIE-002-1", pieces: 3, weightGrams: 1_250, revenueHtCents: 500 })],
      [],
    );
    expect(view.products[0]).toMatchObject({ pieces: 3, weightGrams: 1_250 });
  });

  it("regroupe par famille, un SKU hors catalogue sous « Hors catalogue »", () => {
    const view = productSalesReportOf(
      "month",
      PERIODS,
      [
        tally({ sku: "VIE-001-1", revenueHtCents: 1_000 }),
        tally({ sku: "VIE-002-1", revenueHtCents: 500 }),
        tally({ sku: "VIE-002-1", period: "previous", revenueHtCents: 200 }),
        tally({ sku: "OLD-001-1", familyId: null, familyName: null, revenueHtCents: 2_000 }),
      ],
      [],
    );
    expect(view.families).toEqual([
      {
        familyId: null,
        name: OUTSIDE_CATALOGUE_LABEL,
        products: 1,
        revenueHtCents: 2_000,
        previousRevenueHtCents: 0,
      },
      {
        familyId: "fam-vien",
        name: "Viennoiseries",
        products: 2,
        revenueHtCents: 1_500,
        previousRevenueHtCents: 200,
      },
    ]);
  });

  it("porte la somme des lignes et le CA marchandises de chaque période, sans les confondre", () => {
    const view = productSalesReportOf(
      "month",
      PERIODS,
      [
        tally({ sku: "VIE-001-1", revenueHtCents: 1_000 }),
        tally({ sku: "VIE-001-1", period: "previous", revenueHtCents: 300 }),
      ],
      [{ period: "current", goodsHtCents: 900 }],
    );
    expect(view.current).toEqual({ ...PERIODS.current, linesHtCents: 1_000, goodsHtCents: 900 });
    expect(view.previous).toEqual({ ...PERIODS.previous, linesHtCents: 300, goodsHtCents: 0 });
  });

  it("rend une vue vide sans vente", () => {
    const view = productSalesReportOf("90", PERIODS, [], []);
    expect(view).toMatchObject({ period: "90", products: [], families: [] });
  });

  it("dit qui achète un produit, et lequel se vend pour la première fois", () => {
    const view = productSalesReportOf(
      "month",
      PERIODS,
      [tally({ sku: "OLD" }), tally({ sku: "NEW" }), tally({ sku: "STOPPED", period: "previous" })],
      [],
      {
        clients: [{ sku: "OLD", clients: 4, returningClients: 3, topClientHtCents: 900 }],
        soldBefore: ["OLD", "STOPPED"],
      },
    );
    const rowOf = (sku: string) => view.products.find((row) => row.sku === sku);
    expect(rowOf("OLD")).toMatchObject({
      clients: 4,
      returningClients: 3,
      topClientHtCents: 900,
      firstSale: false,
    });
    expect(rowOf("NEW")).toMatchObject({ clients: 0, firstSale: true });
    // Plus vendu sur la période : ce n'est pas une première vente.
    expect(rowOf("STOPPED")).toMatchObject({ firstSale: false });
  });
});
