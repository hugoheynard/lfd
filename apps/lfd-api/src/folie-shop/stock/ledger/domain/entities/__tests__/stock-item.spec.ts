import { StockUnitMismatchError } from "../../errors/ledger-errors.js";
import { StockItem } from "../stock-item.js";

const AT = new Date(0);

describe("StockItem", () => {
  it("garde l'unité posée à la première entrée", () => {
    const item = StockItem.register("SKU-1", "piece", AT);
    expect(() => item.assertUnit("piece")).not.toThrow();
    expect(item.toPersistence()).toEqual({ itemRef: "SKU-1", unit: "piece", createdAt: AT });
  });

  it("refuse une entrée dans une autre unité, en le disant", () => {
    const item = StockItem.register("FARINE", "gram", AT);
    expect(() => item.assertUnit("piece")).toThrow(StockUnitMismatchError);
    expect(() => item.assertUnit("piece")).toThrow(/se compte en gram, pas en piece/u);
  });
});
