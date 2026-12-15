import { StockValue } from "../../../../ledger/domain/entities/stock-value.js";
import { ShelfBook } from "../../../../shelf/domain/shelf-book.js";
import { countAdjustments } from "../count-posting.js";
import { absoluteValue, valuedGaps } from "../gap-valuation.js";

/** L'en-ligne est lu avant l'entrepôt : l'ordre ne doit pas décider de l'imputation. */
const book = (warehousePicked = 0) =>
  new ShelfBook([
    {
      ...{ binId: "b", binCode: "GENERAL", founding: true, sku: "TEE", corrections: 0 },
      holdings: [
        { locationId: "o", onHand: 5, picked: 0 },
        { locationId: "w", onHand: 3, picked: warehousePicked },
      ],
    },
  ]);

const leaving = (delta: number, picked = 0) =>
  countAdjustments("w", [{ binId: "b", sku: "TEE", delta }], book(picked)).map((line) =>
    line.kind === "move" ? [] : [line.kind, line.place.locationId, line.quantity],
  );

describe("countAdjustments — à qui va l'écart", () => {
  it("prend d'abord à l'entrepôt, puis à l'en-ligne", () => {
    expect(leaving(-3)).toEqual([["exit", "w", 3]]);
    expect(leaving(-4)).toEqual([
      ["exit", "w", 3],
      ["exit", "o", 1],
    ]);
  });

  it("ne prend pas une pièce de l'entrepôt qui est déjà dans un carton", () => {
    expect(leaving(-2, 3)).toEqual([["exit", "o", 2]]);
    expect(leaving(-2, 2)).toEqual([
      ["exit", "w", 1],
      ["exit", "o", 1],
    ]);
  });

  it("donne à l'entrepôt ce qui est en trop, au coût moyen", () => {
    expect(leaving(2)).toEqual([["entryAtAverage", "w", 2]]);
  });
});

describe("valuedGaps — ce que pèsent les écarts", () => {
  const values = new Map([
    [
      "TEE",
      StockValue.rehydrate({
        ...{ itemRef: "TEE", quantity: 3 },
        ...{ valueMillicents: 1_000n, lastAverageMillicents: 333n },
      }),
    ],
    ["NEW", StockValue.empty("NEW")],
  ]);
  const gap = (sku: string, delta: number) => ({ binId: "b", sku, delta });

  it("les signe, et les additionne sans que l'un compense l'autre", () => {
    const weighed = valuedGaps([gap("TEE", -1), gap("TEE", 1)], values);
    expect(weighed.map((one) => one.valueMillicents)).toEqual([-333n, 333n]);
    expect(absoluteValue(weighed)).toBe(666n);
    expect(values.get("TEE")?.quantity).toBe(3);
  });

  it("dit quand un article n'a jamais eu de coût", () => {
    expect(valuedGaps([gap("NEW", 2), gap("ABSENT", 1)], values)).toMatchObject([
      { valueMillicents: 0n, unvalued: true },
      { valueMillicents: 0n, unvalued: true },
    ]);
  });
});
