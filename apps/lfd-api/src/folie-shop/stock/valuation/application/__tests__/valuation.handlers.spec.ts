import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { KnownArticles, labelOf } from "../../../../catalogue/channels/__tests__/known-articles.js";
import type { CostDocument } from "../../../channels/purchasing/index.js";
import { UnfinishedValuationDayError } from "../../domain/valuation-errors.js";
import { ListCostVariancesHandler, ListCostVariancesQuery } from "../list-cost-variances.js";
import { GetPastStockValueHandler, GetPastStockValueQuery } from "../get-past-stock-value.js";
import { GetStockValuationHandler, GetStockValuationQuery } from "../get-stock-valuation.js";
import { LedgerStockValuation } from "../ledger-stock-valuation.js";
import { SourceDocuments } from "../source-documents.js";
import {
  CostDocumentsOf,
  ListedVariances,
  SettableLedger,
  StockDocumentsOf,
} from "./valuation-doubles.js";

/** Minuit passé d'une minute à Paris, la veille en UTC. */
const clock = new FixedClock(new Date("2000-06-09T22:01:00.000Z"));
const DAYS = { from: "2000-06-01", to: "2000-06-10" };

describe("GetPastStockValueHandler", () => {
  const ledger = new SettableLedger();
  const handler = new GetPastStockValueHandler(ledger, new KnownArticles("TEE"), clock);

  it("additionne tout, rend une page, et nomme ses articles", async () => {
    ledger.balances = [
      { sku: "CAP", pieces: 1, valueMillicents: 7n },
      { sku: "TEE", pieces: 2, valueMillicents: 5n },
    ];
    const view = await handler.execute(
      new GetPastStockValueQuery("2000-06-09", { offset: 1, limit: 1 }),
    );
    expect(view).toEqual({
      day: "2000-06-09",
      total: { pieces: 3, valueMillicents: 12n },
      count: 2,
      items: [{ sku: "TEE", pieces: 2, valueMillicents: 5n, article: labelOf("TEE") }],
    });
    expect(ledger.asked).toEqual(["2000-06-09T22:00:00.000Z"]);
  });

  it("le jour est celui de Paris : aujourd'hui n'est pas fini", async () => {
    await expect(
      handler.execute(new GetPastStockValueQuery("2000-06-10", { offset: 0, limit: 1 })),
    ).rejects.toBeInstanceOf(UnfinishedValuationDayError);
  });
});

describe("GetStockValuationHandler", () => {
  it("les totaux portent sur toute la période, quelle que soit la page", async () => {
    const ledger = new SettableLedger();
    ledger.sums = {
      opening: [],
      movements: ["A", "B", "C"].map((sku) => ({
        ...{ sku, reason: "receipt", entering: true, pieces: 1, valueMillicents: 11n },
      })),
    };
    const catalogue = new KnownArticles();
    const handler = new GetStockValuationHandler(
      new LedgerStockValuation(ledger, new ListedVariances(), clock),
      catalogue,
    );
    const view = await handler.execute(new GetStockValuationQuery(DAYS, { offset: 2, limit: 5 }));
    expect(view.totals.closing).toEqual({ pieces: 3, valueMillicents: 33n });
    expect([view.count, view.items.map(({ sku }) => sku)]).toEqual([3, ["C"]]);
    expect(catalogue.asked).toEqual([["C"]]);
  });
});

describe("ListCostVariancesHandler", () => {
  it("rattache chaque écart à son document, au stock ou aux achats", async () => {
    const variances = new ListedVariances();
    const row = (id: string, sku: string | null, type: string, sourceId: string) => ({
      ...{ id, sku, occurredAt: clock.now(), amountMillicents: 10n },
      source: { type, id: sourceId },
    });
    variances.rows.push(
      row("v1", "TEE", "folie_shop_landed_cost_reversal", "cost-1"),
      row("v2", "CAP", "folie_shop_supplier_invoice", "inv-1"),
      row("v3", null, "folie_shop_stock_receipt", "rec-1"),
      row("v4", "TEE", "folie_shop_supplier_return", "gone"),
    );
    const shipment = { kind: "shipment", id: "sh-1", reference: "MSKU-1" } as const;
    const invoice = { kind: "supplier_invoice", id: "inv-1", reference: "F-12" } as const;
    const receipt = { kind: "receipt", id: "rec-1", reference: "MSKU-2" } as const;
    const purchasing = new CostDocumentsOf(
      new Map<string, CostDocument>([
        ["cost-1", shipment],
        ["inv-1", invoice],
      ]),
    );
    const view = await new ListCostVariancesHandler(
      variances,
      new SourceDocuments(new StockDocumentsOf([receipt]), purchasing),
      new KnownArticles("TEE"),
      clock,
    ).execute(new ListCostVariancesQuery(DAYS, { offset: 0, limit: 10 }));

    expect(view).toMatchObject({ count: 4, totalMillicents: 40n });
    expect(view.items.map(({ source }) => source.document)).toEqual([
      shipment,
      invoice,
      receipt,
      null,
    ]);
    expect(view.items.map(({ article }) => article)).toEqual([
      labelOf("TEE"),
      null,
      null,
      labelOf("TEE"),
    ]);
    expect(purchasing.asked).toEqual([
      { landedCostIds: ["cost-1"], supplierInvoiceIds: ["inv-1"], supplierReturnIds: ["gone"] },
    ]);
  });
});
