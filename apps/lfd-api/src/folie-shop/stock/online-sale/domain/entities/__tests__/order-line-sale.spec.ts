import { InvalidStockQuantityError } from "../../../../ledger/domain/errors/ledger-errors.js";
import {
  MoreReturnedThanSoldError,
  NotSoldWithOrderLineError,
} from "../../errors/online-sale-errors.js";
import { OrderLineSale } from "../order-line-sale.js";

const sale = (pieces = [{ sku: "TEE", quantity: 3 }]) =>
  OrderLineSale.leave({ orderLineRef: "l-1", locationId: "o", pieces, at: new Date(0) });

describe("OrderLineSale — une ligne partie", () => {
  it("réunit ce qui était réservé en deux fois, par article, dans l'ordre des verrous", () => {
    const left = sale([
      { sku: "TEE", quantity: 1 },
      { sku: "CAP", quantity: 2 },
      { sku: "TEE", quantity: 2 },
    ]);
    expect(left.skus).toEqual(["CAP", "TEE"]);
    expect(left.itemOf("TEE")).toEqual({ sku: "TEE", quantity: 3, returned: 0 });
  });

  it("n'en rend jamais plus qu'il n'en est parti, en une ou plusieurs fois", () => {
    const left = sale();
    left.takeBack({ sku: "TEE", quantity: 2 });
    expect(() => {
      left.takeBack({ sku: "TEE", quantity: 2 });
    }).toThrow(MoreReturnedThanSoldError);
    left.takeBack({ sku: "TEE", quantity: 1 });
    expect(left.itemOf("TEE").returned).toBe(3);
    expect(() => {
      left.assertReturnable({ sku: "TEE", quantity: 1 });
    }).toThrow("il n'en reste que 0");
  });

  it("ne rend ni un autre article, ni une quantité fausse", () => {
    const left = sale();
    expect(() => {
      left.takeBack({ sku: "CAP", quantity: 1 });
    }).toThrow(NotSoldWithOrderLineError);
    for (const quantity of [0, -1, 1.5]) {
      expect(() => {
        left.takeBack({ sku: "TEE", quantity });
      }).toThrow(InvalidStockQuantityError);
    }
    expect(left.itemOf("TEE").returned).toBe(0);
  });
});
