import type { ProductClient } from "@lfd/backoffice-contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { UnknownProductSkuError } from "../../../domain/errors/product-trend-errors.js";
import { ProductClientsReader } from "../../../domain/ports/product-clients.reader.js";
import { ProductTrendReader } from "../../../domain/ports/product-trend.reader.js";
import type { ProductDayTally } from "../../../domain/product-trend/product-trend.js";
import type { DaySpan } from "../../../domain/revenue/revenue-periods.js";
import { GetProductClientsHandler } from "../get-product-clients.handler.js";
import { GetProductClientsQuery } from "../get-product-clients.query.js";
import { GetProductTrendHandler } from "../get-product-trend.handler.js";
import { GetProductTrendQuery } from "../get-product-trend.query.js";

// 23 h 30 UTC : déjà le lendemain à Paris.
const clock = new FixedClock(new Date("2026-12-10T23:30:00.000Z"));

class FakeTrendReader extends ProductTrendReader {
  readonly spans: DaySpan[] = [];
  constructor(private readonly name: string | null) {
    super();
  }
  nameOf(): Promise<string | null> {
    return Promise.resolve(this.name);
  }
  dayTallies(_sku: string, span: DaySpan): Promise<readonly ProductDayTally[]> {
    this.spans.push(span);
    return Promise.resolve([
      { day: "2026-12-11", orders: 1, pieces: 3, weightGrams: 0, revenueHtCents: 450 },
    ]);
  }
}

class FakeClientsReader extends ProductClientsReader {
  readonly spans: DaySpan[] = [];
  constructor(private readonly name: string | null) {
    super();
  }
  nameOf(): Promise<string | null> {
    return Promise.resolve(this.name);
  }
  clients(_sku: string, span: DaySpan): Promise<readonly ProductClient[]> {
    this.spans.push(span);
    return Promise.resolve([
      {
        clientKey: "company:c1",
        kind: "company",
        companyId: "c1",
        name: "Le Piaf",
        orders: 2,
        pieces: 6,
        weightGrams: 0,
        revenueHtCents: 900,
      },
    ]);
  }
}

describe("GetProductTrendHandler", () => {
  it("lit les barres jusqu'au jour de Paris, et nomme le produit", async () => {
    const reader = new FakeTrendReader("Croissant");
    const view = await new GetProductTrendHandler(reader, clock).execute(
      new GetProductTrendQuery("VIE-001-1", "day"),
    );
    expect(reader.spans[0]?.to).toBe("2026-12-11");
    expect(view).toMatchObject({ sku: "VIE-001-1", name: "Croissant", grain: "day" });
    expect(view.bars.at(-1)).toEqual({
      from: "2026-12-11",
      to: "2026-12-11",
      orders: 1,
      pieces: 3,
      weightGrams: 0,
      revenueHtCents: 450,
    });
  });

  it("refuse un SKU sans ligne ni article, en le nommant", async () => {
    const run = new GetProductTrendHandler(new FakeTrendReader(null), clock).execute(
      new GetProductTrendQuery("XXX-404", "week"),
    );
    await expect(run).rejects.toBeInstanceOf(UnknownProductSkuError);
    await expect(run).rejects.toThrow("XXX-404");
  });
});

describe("GetProductClientsHandler", () => {
  it("lit la période courante du chiffre d'affaires", async () => {
    const reader = new FakeClientsReader("Croissant");
    const view = await new GetProductClientsHandler(reader, clock).execute(
      new GetProductClientsQuery("VIE-001-1", "month", "2026-10"),
    );
    expect(reader.spans).toEqual([{ from: "2026-10-01", to: "2026-10-31" }]);
    expect(view).toMatchObject({
      sku: "VIE-001-1",
      name: "Croissant",
      period: "month",
      from: "2026-10-01",
      to: "2026-10-31",
    });
    expect(view.clients.map((client) => client.clientKey)).toEqual(["company:c1"]);
  });

  it("refuse un SKU sans ligne ni article", async () => {
    await expect(
      new GetProductClientsHandler(new FakeClientsReader(null), clock).execute(
        new GetProductClientsQuery("XXX-404", "30"),
      ),
    ).rejects.toBeInstanceOf(UnknownProductSkuError);
  });
});
