import { InvalidStockQuantityError } from "../../../../ledger/domain/errors/ledger-errors.js";
import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import { StockLocationNotActiveError } from "../../../../location/domain/errors/location-errors.js";
import {
  DuplicateSoldSkuError,
  EmptyShopSalesError,
  FutureSalesDayError,
  InvalidSalesDayError,
  NotAShopError,
} from "../../errors/shop-sales-errors.js";
import { ShopSales, type ShopSalesInput } from "../shop-sales.js";

const shop = () => StockLocation.openShop({ id: "s", name: "Boutique", binId: "s-gen" });
const TODAY = "2000-03-01";

const record = (over: Partial<ShopSalesInput> = {}) =>
  ShopSales.record({
    ...{ id: "v", shop: shop(), soldOn: TODAY, today: TODAY, supplement: false },
    ...{ by: "ana", at: new Date(0), lines: [{ sku: "TEE", quantity: 3 }] },
    ...over,
  });

describe("ShopSales — un constat", () => {
  it("sort ce qu'il y a, au plus, et note le reste", () => {
    const sales = record({
      lines: [
        { sku: "TEE", quantity: 3 },
        { sku: "CAP", quantity: 2 },
        { sku: "MUG", quantity: 1 },
      ],
    });
    const present: Readonly<Record<string, number>> = { TEE: 3, CAP: 1 };
    sales.measureAgainst((sku) => present[sku] ?? 0);
    expect(sales.lines.map((line) => [line.sku, line.posted, line.missing])).toEqual([
      ["TEE", 3, 0],
      ["CAP", 1, 1],
      ["MUG", 0, 1],
    ]);
  });

  it("se saisit pour aujourd'hui ou un jour passé, jamais à venir", () => {
    expect(record().soldOn).toBe(TODAY);
    expect(record({ soldOn: " 2000-02-29 " }).soldOn).toBe("2000-02-29");
    expect(() => record({ soldOn: "2000-03-02" })).toThrow(FutureSalesDayError);
    expect(() => record({ soldOn: "2000-02-30" })).toThrow(InvalidSalesDayError);
    expect(() => record({ soldOn: "hier" })).toThrow(InvalidSalesDayError);
  });

  it("refuse ce qui ne peut pas être vrai", () => {
    const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
    const closed = shop();
    closed.archive({ holdsStock: false, activeHosted: [], incomingTransfers: [] });
    const line = { sku: "TEE", quantity: 1 };
    expect(() => record({ shop: warehouse })).toThrow(NotAShopError);
    expect(() => record({ shop: closed })).toThrow(StockLocationNotActiveError);
    expect(() => record({ lines: [] })).toThrow(EmptyShopSalesError);
    expect(() => record({ lines: [line, line] })).toThrow(DuplicateSoldSkuError);
    expect(() => record({ lines: [{ ...line, quantity: 0 }] })).toThrow(InvalidStockQuantityError);
  });
});
