import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import { StockBinNotFoundError } from "../../../../location/domain/errors/location-errors.js";
import { DoubtOutsideWarehouseError, DoubtSettledError } from "../../errors/doubt-errors.js";
import { StockDoubt } from "../stock-doubt.js";

const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
const shop = StockLocation.openShop({ id: "s", name: "Boutique", binId: "s-gen" });
const at = (minute: number) => new Date(minute * 60_000);
const raised = () =>
  StockDoubt.raise({ id: "d", location: warehouse, sku: "TEE", binId: "w-gen", at: at(0) });

describe("StockDoubt", () => {
  it("ne se signale que sur une étagère en service d'un entrepôt", () => {
    const input = { id: "d", sku: "TEE", at: at(0) };
    expect(() => StockDoubt.raise({ ...input, location: shop, binId: "s-gen" })).toThrow(
      DoubtOutsideWarehouseError,
    );
    expect(() => StockDoubt.raise({ ...input, location: warehouse, binId: "s-gen" })).toThrow(
      StockBinNotFoundError,
    );
  });

  it("un second signal garde le premier instant, et repousse le comptage qui le lèverait", () => {
    const doubt = raised();
    doubt.repeat(warehouse, "w-gen", at(5));
    expect([doubt.raisedAt, doubt.lastRaisedAt]).toEqual([at(0), at(5)]);
  });

  /** Régression : deux signalements simultanés rendaient un 500, le second parti ayant écrit d'abord. */
  it("un signal arrivé avant, écrit après, ne recule pas le dernier instant", () => {
    const doubt = StockDoubt.raise({
      ...{ id: "d", location: warehouse, sku: "TEE", binId: "w-gen", at: at(3) },
    });
    doubt.repeat(warehouse, "w-gen", at(2));
    expect([doubt.raisedAt, doubt.lastRaisedAt]).toEqual([at(3), at(3)]);
  });

  it("se lève une fois, et ne se rafraîchit plus", () => {
    const doubt = raised();
    doubt.settle("c", at(1));
    expect(doubt.toPersistence()).toMatchObject({ settledAt: at(1), settledByCountId: "c" });
    expect(() => doubt.settle("c2", at(2))).toThrow(DoubtSettledError);
    expect(() => doubt.repeat(warehouse, "w-gen", at(2))).toThrow(DoubtSettledError);
  });
});
