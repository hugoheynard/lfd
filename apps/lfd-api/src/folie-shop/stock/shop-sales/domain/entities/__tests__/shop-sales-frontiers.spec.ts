import {
  InvalidItemRefError,
  InvalidStockQuantityError,
} from "../../../../ledger/domain/errors/ledger-errors.js";
import { STOCK_QUANTITY_MAX } from "../../../../ledger/domain/stock-item-ref.js";
import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import {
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

describe("ShopSales — le jour, aux bords du calendrier", () => {
  it("la veille d'un changement d'année est passée, le lendemain ne l'est pas", () => {
    expect(record({ today: "2001-01-01", soldOn: "2000-12-31" }).soldOn).toBe("2000-12-31");
    expect(() => record({ today: "2000-12-31", soldOn: "2001-01-01" })).toThrow(
      FutureSalesDayError,
    );
  });

  it("le 29 février n'existe que les années bissextiles", () => {
    expect(record({ today: "2000-03-01", soldOn: "2000-02-29" }).soldOn).toBe("2000-02-29");
    expect(() => record({ today: "2001-03-01", soldOn: "2001-02-29" })).toThrow(
      InvalidSalesDayError,
    );
    // 2100 n'est pas bissextile : le siècle ne l'est que s'il se divise par 400.
    expect(() => record({ today: "2100-03-01", soldOn: "2100-02-29" })).toThrow(
      InvalidSalesDayError,
    );
  });

  it.each(["2000-3-1", "2000-03-1", "20000301", "", "   ", "2000-03-01T00:00:00Z"])(
    "refuse la forme %p",
    (soldOn) => {
      expect(() => record({ soldOn })).toThrow(InvalidSalesDayError);
    },
  );
});

describe("ShopSales — des lignes qui ne peuvent pas être vraies", () => {
  it.each([0, -1, 1.5, Number.NaN, STOCK_QUANTITY_MAX + 1])(
    "refuse %p pièces vendues",
    (quantity) => {
      expect(() => record({ lines: [{ sku: "TEE", quantity }] })).toThrow(
        InvalidStockQuantityError,
      );
    },
  );

  it("accepte le plus grand entier que le registre porte", () => {
    const sales = record({ lines: [{ sku: "TEE", quantity: STOCK_QUANTITY_MAX }] });
    expect(sales.lines[0]).toMatchObject({
      quantity: STOCK_QUANTITY_MAX,
      posted: STOCK_QUANTITY_MAX,
    });
  });

  it("refuse un SKU vide, et un lot où l'une des lignes est fausse n'en laisse passer aucune", () => {
    expect(() => record({ lines: [{ sku: "", quantity: 1 }] })).toThrow(InvalidItemRefError);
    expect(() =>
      record({
        lines: [
          { sku: "TEE", quantity: 1 },
          { sku: "CAP", quantity: 0 },
        ],
      }),
    ).toThrow(InvalidStockQuantityError);
  });

  it("une boutique en ligne ou un transit n'ont pas de caisse", () => {
    const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
    const online = StockLocation.openOnline({ id: "o", name: "En ligne", host: warehouse });
    const transit = StockLocation.openTransit({ id: "t", name: "Transit", binId: "t-1" });
    expect(() => record({ shop: online })).toThrow(NotAShopError);
    expect(() => record({ shop: transit })).toThrow(NotAShopError);
  });
});

describe("ShopSales — confronter au physique", () => {
  const measured = (quantity: number, onHand: number) => {
    const sales = record({ lines: [{ sku: "TEE", quantity }] });
    sales.measureAgainst(() => onHand);
    return sales.lines[0];
  };

  it("juste assez de pièces : tout sort, rien ne manque ; une de moins : une manque", () => {
    expect(measured(4, 4)).toMatchObject({ posted: 4, missing: 0 });
    expect(measured(4, 3)).toMatchObject({ posted: 3, missing: 1 });
  });

  it("un physique négatif ou nul ne sort rien, et tout le vendu manque", () => {
    expect(measured(4, 0)).toMatchObject({ posted: 0, missing: 4 });
    expect(measured(4, -3)).toMatchObject({ posted: 0, missing: 4 });
  });

  it("une seconde mesure repart de ce que la caisse a dit, pas de ce qu'on avait sorti", () => {
    const sales = record({ lines: [{ sku: "TEE", quantity: 5 }] });
    sales.measureAgainst(() => 1);
    sales.measureAgainst(() => 5);
    expect(sales.lines[0]).toMatchObject({ posted: 5, missing: 0 });
  });

  it("posted + missing égale toujours la quantité vendue", () => {
    for (const onHand of [-2, 0, 1, 6, 7, 99]) {
      const line = measured(6, onHand);
      expect((line?.posted ?? 0) + (line?.missing ?? 0)).toBe(6);
    }
  });
});

describe("ShopSales — le lot et ses suites", () => {
  it("un complément se dit tel, un lot neuf n'a relâché aucune promesse", () => {
    const sales = record({ supplement: true });
    expect(sales.toPersistence()).toMatchObject({ supplement: true, releasedHolders: [] });
    sales.noteReleased(["TR-2000-0001"]);
    expect(sales.toPersistence().releasedHolders).toEqual(["TR-2000-0001"]);
  });
});
