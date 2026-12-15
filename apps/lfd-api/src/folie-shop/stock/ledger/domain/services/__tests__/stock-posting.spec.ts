import { StockItem } from "../../entities/stock-item.js";
import { StockValue } from "../../entities/stock-value.js";
import {
  InvalidItemRefError,
  InvalidStockQuantityError,
  InvalidStockValueError,
  StockUnitMismatchError,
  StockValueShortageError,
  UnknownStockItemError,
} from "../../errors/ledger-errors.js";
import type { StockPostingLine, ValuedEntryLine } from "../../stock-posting-line.js";
import { compareCodes, StockPosting } from "../stock-posting.js";

const AT = new Date(0);
const W = { locationId: "w", binId: "w-gen" };
const W2 = { locationId: "w", binId: "w-a1" };

function receipt(itemRef: string, quantity: number, value: bigint): ValuedEntryLine {
  return {
    kind: "entry",
    reason: "receipt",
    itemRef,
    quantity,
    unit: "piece",
    valueMillicents: value,
    place: W,
  };
}

function ids(): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `m${String(next)}`;
  };
}

describe("StockPosting.of — la validation", () => {
  it.each([0, -1, 1.5, 2_147_483_648])("refuse la quantité %s", (quantity) => {
    expect(() => StockPosting.of([receipt("SKU", quantity, 0n)])).toThrow(
      InvalidStockQuantityError,
    );
  });

  it("refuse une entrée de valeur négative, une référence vide", () => {
    expect(() => StockPosting.of([receipt("SKU", 1, -1n)])).toThrow(InvalidStockValueError);
    expect(() => StockPosting.of([receipt("", 1, 0n)])).toThrow(InvalidItemRefError);
  });

  it("range les lignes dans l'ordre des verrous : article, lot, emplacement, adresse", () => {
    const posting = StockPosting.of([
      receipt("B", 1, 0n),
      { ...receipt("A", 1, 0n), place: W2 },
      receipt("A", 1, 0n),
    ]);
    expect(
      posting.lines.map((line) => [line.itemRef, line.kind === "move" ? "" : line.place.binId]),
    ).toEqual([
      ["A", "w-a1"],
      ["A", "w-gen"],
      ["B", "w-gen"],
    ]);
    expect(posting.itemRefs).toEqual(["A", "B"]);
  });

  it("compare les codes octet par octet, jamais selon la langue", () => {
    expect(["b", "B", "a", "É"].sort(compareCodes)).toEqual(["B", "a", "b", "É"]);
  });
});

describe("StockPosting — les articles", () => {
  it("crée l'article à sa première entrée, avec son unité", () => {
    const created = StockPosting.of([receipt("NEW", 2, 0n), receipt("NEW", 1, 0n)]).newItems(
      new Map(),
      AT,
    );
    expect(created.map((item) => item.toPersistence())).toEqual([
      { itemRef: "NEW", unit: "piece", createdAt: AT },
    ]);
  });

  it("refuse une entrée dans une autre unité", () => {
    const known = new Map([["SKU", StockItem.register("SKU", "gram", AT)]]);
    expect(() => StockPosting.of([receipt("SKU", 1, 0n)]).newItems(known, AT)).toThrow(
      StockUnitMismatchError,
    );
  });

  it("refuse de sortir ou de déplacer un article jamais entré", () => {
    const exit: StockPostingLine = {
      kind: "exit",
      reason: "write_off",
      itemRef: "GHOST",
      quantity: 1,
      place: W,
    };
    expect(() => StockPosting.of([exit]).newItems(new Map(), AT)).toThrow(UnknownStockItemError);
  });
});

describe("StockPosting — les mouvements valorisés", () => {
  it("une entrée porte sa valeur, une sortie le coût moyen, un déplacement la même valeur sur ses deux jambes", () => {
    const value = StockValue.empty("SKU");
    const values = new Map([["SKU", value]]);
    const entered = StockPosting.of([receipt("SKU", 3, 1_000n)]).movements(values, ids());
    expect(entered).toEqual([
      {
        id: "m1",
        locationId: "w",
        binId: "w-gen",
        itemRef: "SKU",
        lotRef: "NONE",
        delta: 3,
        valueMillicents: 1_000n,
        reason: "receipt",
      },
    ]);

    const moved = StockPosting.of([
      { kind: "move", reason: "bin_move", itemRef: "SKU", quantity: 1, from: W, to: W2 },
    ]).movements(values, ids());
    expect(moved.map((m) => [m.binId, m.delta, m.valueMillicents])).toEqual([
      ["w-gen", -1, -333n],
      ["w-a1", 1, 333n],
    ]);
    expect(value.toPersistence()).toMatchObject({ quantity: 3, valueMillicents: 1_000n });

    const left = StockPosting.of([
      { kind: "exit", reason: "write_off", itemRef: "SKU", quantity: 3, place: W },
    ]).movements(values, ids());
    expect(left.map((m) => [m.delta, m.valueMillicents])).toEqual([[-3, -1_000n]]);
    expect(value.toPersistence()).toMatchObject({ quantity: 0, valueMillicents: 0n });
  });

  it("une entrée d'inventaire se valorise au coût moyen", () => {
    const value = StockValue.empty("SKU");
    value.receive(4, 1_000n);
    const [movement] = StockPosting.of([
      {
        kind: "entryAtAverage",
        reason: "count_adjust",
        itemRef: "SKU",
        quantity: 2,
        unit: "piece",
        place: W,
      },
    ]).movements(new Map([["SKU", value]]), ids());
    expect(movement).toMatchObject({ delta: 2, valueMillicents: 500n, reason: "count_adjust" });
  });

  it("une sortie au-delà de la valeur tenue est refusée", () => {
    const values = new Map([["SKU", StockValue.empty("SKU")]]);
    const exit: StockPostingLine = {
      kind: "exit",
      reason: "sale",
      itemRef: "SKU",
      quantity: 1,
      place: W,
    };
    expect(() => StockPosting.of([exit]).movements(values, ids())).toThrow(StockValueShortageError);
  });
});
