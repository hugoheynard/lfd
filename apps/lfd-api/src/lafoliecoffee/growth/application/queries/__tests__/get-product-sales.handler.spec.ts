import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { ProductSalesReader } from "../../../domain/ports/product-sales.reader.js";
import type {
  GoodsTally,
  ProductSalesTally,
} from "../../../domain/product-sales/product-sales-report.js";
import type { RevenuePeriods } from "../../../domain/revenue/revenue-periods.js";
import { GetProductSalesHandler } from "../get-product-sales.handler.js";
import { GetProductSalesQuery } from "../get-product-sales.query.js";

class FakeReader extends ProductSalesReader {
  readonly read: RevenuePeriods[] = [];
  productTallies(periods: RevenuePeriods): Promise<readonly ProductSalesTally[]> {
    this.read.push(periods);
    return Promise.resolve([
      {
        period: "current",
        sku: "VIE-001-1",
        name: "Croissant",
        familyId: "fam-vien",
        familyName: "Viennoiseries",
        orders: 2,
        pieces: 6,
        weightGrams: 0,
        revenueHtCents: 600,
      },
    ]);
  }
  goodsTallies(periods: RevenuePeriods): Promise<readonly GoodsTally[]> {
    this.read.push(periods);
    return Promise.resolve([{ period: "current", goodsHtCents: 550 }]);
  }
}

describe("GetProductSalesHandler", () => {
  it("lit les deux périodes du chiffre d'affaires au jour de Paris, et assemble la vue", async () => {
    const reader = new FakeReader();
    // 23 h 30 UTC : déjà le lendemain à Paris.
    const view = await new GetProductSalesHandler(
      reader,
      new FixedClock(new Date("2026-12-10T23:30:00.000Z")),
    ).execute(new GetProductSalesQuery("month"));
    const expected = {
      current: { from: "2026-12-01", to: "2026-12-11" },
      previous: { from: "2026-11-01", to: "2026-11-11" },
    };
    expect(reader.read).toEqual([expected, expected]);
    expect(view.current).toEqual({ ...expected.current, linesHtCents: 600, goodsHtCents: 550 });
    expect(view.products.map((row) => row.sku)).toEqual(["VIE-001-1"]);
  });

  it("lit un mois passé entier", async () => {
    const reader = new FakeReader();
    await new GetProductSalesHandler(
      reader,
      new FixedClock(new Date("2026-12-10T10:00:00.000Z")),
    ).execute(new GetProductSalesQuery("month", "2026-10"));
    expect(reader.read[0]).toEqual({
      current: { from: "2026-10-01", to: "2026-10-31" },
      previous: { from: "2026-09-01", to: "2026-09-30" },
    });
  });
});
