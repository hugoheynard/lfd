import type {
  BasketClientele,
  ProductCompanion,
  ProductSearchHit,
} from "@lfd/backoffice-contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { UnknownProductSkuError } from "../../../domain/errors/product-trend-errors.js";
import {
  type CompanionOrders,
  ProductCompanionsReader,
} from "../../../domain/ports/product-companions.reader.js";
import { ProductFinder } from "../../../domain/ports/product-finder.js";
import { ProductSalesTrendReader } from "../../../domain/ports/product-sales-trend.reader.js";
import type { ProductSpanTally } from "../../../domain/product-sales/product-sales-trend.js";
import type { DaySpan } from "../../../domain/revenue/revenue-periods.js";
import { GetProductCompanionsHandler } from "../get-product-companions.handler.js";
import { GetProductCompanionsQuery } from "../get-product-companions.query.js";
import { GetProductSalesTrendHandler } from "../get-product-sales-trend.handler.js";
import { GetProductSalesTrendQuery } from "../get-product-sales-trend.query.js";
import { SearchProductsHandler } from "../search-products.handler.js";
import { SearchProductsQuery } from "../search-products.query.js";

// 23 h 30 UTC : déjà le lendemain à Paris.
const clock = new FixedClock(new Date("2026-12-10T23:30:00.000Z"));

class FakeTrend extends ProductSalesTrendReader {
  readonly asked: [readonly DaySpan[], BasketClientele | null][] = [];
  spanTallies(
    spans: readonly DaySpan[],
    clientele: BasketClientele | null,
  ): Promise<readonly ProductSpanTally[]> {
    this.asked.push([spans, clientele]);
    return Promise.resolve([]);
  }
}

class FakeCompanions extends ProductCompanionsReader {
  readonly spans: DaySpan[] = [];
  constructor(private readonly name: string | null) {
    super();
  }
  nameOf(): Promise<string | null> {
    return Promise.resolve(this.name);
  }
  orders(_sku: string, span: DaySpan): Promise<CompanionOrders> {
    this.spans.push(span);
    return Promise.resolve({ allOrders: 10, productOrders: 4 });
  }
  companions(_sku: string, span: DaySpan): Promise<readonly ProductCompanion[]> {
    this.spans.push(span);
    return Promise.resolve([{ sku: "PAI-001-1", name: "Pain", togetherOrders: 3, orders: 5 }]);
  }
}

class FakeFinder extends ProductFinder {
  readonly asked: (readonly string[])[] = [];
  search(words: readonly string[]): Promise<readonly ProductSearchHit[]> {
    this.asked.push(words);
    return Promise.resolve([]);
  }
}

it("l'évolution lit huit semaines jusqu'au jour de Paris, pour la clientèle demandée", async () => {
  const reader = new FakeTrend();
  const view = await new GetProductSalesTrendHandler(reader, clock).execute(
    new GetProductSalesTrendQuery("week", "pro"),
  );
  expect(view.spans).toHaveLength(8);
  expect(view.spans.at(-1)).toEqual({ from: "2026-12-07", to: "2026-12-11" });
  expect(reader.asked).toEqual([[view.spans, "pro"]]);
});

it("les achats ensemble lisent la période, et refusent un SKU inconnu", async () => {
  const reader = new FakeCompanions("Croissant");
  const view = await new GetProductCompanionsHandler(reader, clock).execute(
    new GetProductCompanionsQuery("VIE-001-1", "month", "2026-10"),
  );
  const october = { from: "2026-10-01", to: "2026-10-31" };
  expect(reader.spans).toEqual([october, october]);
  expect(view).toMatchObject({ ...october, name: "Croissant", allOrders: 10, productOrders: 4 });

  await expect(
    new GetProductCompanionsHandler(new FakeCompanions(null), clock).execute(
      new GetProductCompanionsQuery("XXX-404", "30"),
    ),
  ).rejects.toBeInstanceOf(UnknownProductSkuError);
});

it("la recherche plie la saisie avant de chercher", async () => {
  const finder = new FakeFinder();
  await new SearchProductsHandler(finder).execute(new SearchProductsQuery("Pâte Brisée"));
  expect(finder.asked).toEqual([["pate", "brisee"]]);
});
