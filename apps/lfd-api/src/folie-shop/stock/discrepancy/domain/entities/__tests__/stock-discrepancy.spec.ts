import { DiscrepancyClosedError } from "../../errors/discrepancy-errors.js";
import { StockDiscrepancy } from "../stock-discrepancy.js";

const origin = (shopSalesId: string, pieces: number, minute: number) => ({
  ...{ shopSalesId, pieces },
  at: new Date(minute * 60_000),
});

const open = () =>
  StockDiscrepancy.open({ id: "e", locationId: "s", sku: "TEE" }, origin("v1", 2, 5));

describe("StockDiscrepancy — un écart jusqu'à l'inventaire", () => {
  it("s'augmente d'une vente à l'autre, et garde la dernière", () => {
    const discrepancy = open();
    discrepancy.increase(origin("v2", 3, 9));
    expect(discrepancy.pieces).toBe(5);
    expect(discrepancy.lastRaisedAt).toEqual(new Date(9 * 60_000));
    expect(discrepancy.newOrigins).toHaveLength(2);
  });

  it("relu, il n'écrit que ce qu'on y ajoute", () => {
    const again = StockDiscrepancy.rehydrate(open().toPersistence());
    expect(again.newOrigins).toEqual([]);
    expect(again.pieces).toBe(2);
  });

  it("fermé, il ne bouge plus", () => {
    const discrepancy = open();
    discrepancy.close("c", new Date(0));
    expect(discrepancy.toPersistence()).toMatchObject({ closedByCountId: "c" });
    expect(() => {
      discrepancy.close("c2", new Date(0));
    }).toThrow(DiscrepancyClosedError);
    expect(() => {
      discrepancy.increase(origin("v2", 1, 1));
    }).toThrow(DiscrepancyClosedError);
  });
});
