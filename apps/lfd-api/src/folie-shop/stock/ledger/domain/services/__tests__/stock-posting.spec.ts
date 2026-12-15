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
import type { StockPlace, StockPostingLine, ValuedEntryLine } from "../../stock-posting-line.js";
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
    const entered = StockPosting.of([receipt("SKU", 3, 1_000n)]).settle(values, ids()).movements;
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
    ]).settle(values, ids()).movements;
    expect(moved.map((m) => [m.binId, m.delta, m.valueMillicents])).toEqual([
      ["w-gen", -1, -333n],
      ["w-a1", 1, 333n],
    ]);
    expect(value.toPersistence()).toMatchObject({ quantity: 3, valueMillicents: 1_000n });

    const left = StockPosting.of([
      { kind: "exit", reason: "write_off", itemRef: "SKU", quantity: 3, place: W },
    ]).settle(values, ids()).movements;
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
    ]).settle(new Map([["SKU", value]]), ids()).movements;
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
    expect(() => StockPosting.of([exit]).settle(values, ids()).movements).toThrow(
      StockValueShortageError,
    );
  });
});

describe("StockPosting.of — frontières de la validation", () => {
  it("admet la plus grande quantité qu'une colonne INTEGER tient, et une entrée à valeur nulle", () => {
    expect(() => StockPosting.of([receipt("SKU", 2_147_483_647, 0n)])).not.toThrow();
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])("refuse la quantité %s", (quantity) => {
    expect(() => StockPosting.of([receipt("SKU", quantity, 0n)])).toThrow(
      InvalidStockQuantityError,
    );
  });

  // La quantité se valide sur TOUTES les formes de ligne, pas seulement l'entrée.
  it.each([0, -1, 1.5, 2_147_483_648])(
    "refuse la quantité %s sur une sortie et un déplacement",
    (quantity) => {
      const exit: StockPostingLine = {
        kind: "exit",
        reason: "sale",
        itemRef: "SKU",
        quantity,
        place: W,
      };
      const move: StockPostingLine = {
        kind: "move",
        reason: "bin_move",
        itemRef: "SKU",
        quantity,
        from: W,
        to: W2,
      };
      expect(() => StockPosting.of([exit])).toThrow(InvalidStockQuantityError);
      expect(() => StockPosting.of([move])).toThrow(InvalidStockQuantityError);
    },
  );

  it("refuse une référence avec espace sur une sortie", () => {
    const exit: StockPostingLine = {
      kind: "exit",
      reason: "sale",
      itemRef: "SKU 1",
      quantity: 1,
      place: W,
    };
    expect(() => StockPosting.of([exit])).toThrow(InvalidItemRefError);
  });

  it("une écriture vide ne touche rien", () => {
    const posting = StockPosting.of([]);
    expect(posting.itemRefs).toEqual([]);
    expect(posting.locationIds).toEqual([]);
    expect(posting.newItems(new Map(), AT)).toEqual([]);
    expect(posting.settle(new Map(), ids()).movements).toEqual([]);
  });
});

describe("StockPosting — l'ordre des verrous, axe par axe", () => {
  function keyOf(line: StockPostingLine): readonly string[] {
    const place = line.kind === "move" ? line.from : line.place;
    return [line.itemRef, line.lotRef ?? "NONE", place.locationId, place.binId];
  }

  it("à article égal, le lot départage ; sans lot vaut NONE", () => {
    const posting = StockPosting.of([
      { ...receipt("A", 1, 0n), lotRef: "Z" },
      receipt("A", 1, 0n),
      { ...receipt("A", 1, 0n), lotRef: "B" },
      { ...receipt("A", 1, 0n), lotRef: "NONE" },
    ]);
    expect(posting.lines.map((line) => line.lotRef ?? "NONE")).toEqual(["B", "NONE", "NONE", "Z"]);
  });

  it("à article et lot égaux, l'emplacement départage avant l'adresse", () => {
    const posting = StockPosting.of([
      { ...receipt("A", 1, 0n), place: { locationId: "s", binId: "a" } },
      { ...receipt("A", 1, 0n), place: { locationId: "o", binId: "z" } },
      { ...receipt("A", 1, 0n), place: { locationId: "o", binId: "b" } },
    ]);
    expect(posting.lines.map(keyOf).map((key) => key.slice(2))).toEqual([
      ["o", "b"],
      ["o", "z"],
      ["s", "a"],
    ]);
  });

  // Un déplacement se range par son lieu de DÉPART : c'est lui qui perd des pièces.
  it("range un déplacement par son lieu de départ", () => {
    const move: StockPostingLine = {
      kind: "move",
      reason: "transfer_out",
      itemRef: "A",
      quantity: 1,
      from: { locationId: "m", binId: "m1" },
      to: { locationId: "a", binId: "a1" },
    };
    const entry = { ...receipt("A", 1, 0n), place: { locationId: "n", binId: "n1" } };
    expect(StockPosting.of([entry, move]).lines.map((line) => line.kind)).toEqual([
      "move",
      "entry",
    ]);
    expect(StockPosting.of([move, entry]).lines.map((line) => line.kind)).toEqual([
      "move",
      "entry",
    ]);
  });

  it("deux appels, quel que soit l'ordre de départ, rendent le même ordre", () => {
    const lines = [
      receipt("C", 1, 0n),
      { ...receipt("A", 1, 0n), place: W2 },
      { ...receipt("A", 1, 0n), lotRef: "L1" },
      receipt("B", 1, 0n),
      receipt("A", 1, 0n),
    ];
    const forward = StockPosting.of(lines).lines.map(keyOf);
    const backward = StockPosting.of([...lines].reverse()).lines.map(keyOf);
    expect(backward).toEqual(forward);
  });

  it("des lignes de même clé gardent l'ordre de l'appelant (tri stable)", () => {
    const posting = StockPosting.of([
      receipt("A", 1, 10n),
      receipt("A", 2, 20n),
      receipt("A", 3, 30n),
    ]);
    expect(posting.lines.map((line) => line.quantity)).toEqual([1, 2, 3]);
  });

  it("les majuscules passent avant les minuscules, et les accents après", () => {
    const posting = StockPosting.of(["b", "É", "B", "a"].map((ref) => receipt(ref, 1, 0n)));
    expect(posting.itemRefs).toEqual(["B", "a", "b", "É"]);
    expect(posting.lines.map((line) => line.itemRef)).toEqual(["B", "a", "b", "É"]);
  });

  it("un article touché par deux lignes n'apparaît qu'une fois dans itemRefs", () => {
    const posting = StockPosting.of([receipt("A", 1, 0n), { ...receipt("A", 1, 0n), place: W2 }]);
    expect(posting.itemRefs).toEqual(["A"]);
  });

  it("locationIds liste les emplacements touchés, une fois chacun", () => {
    const posting = StockPosting.of([
      { kind: "move", reason: "bin_move", itemRef: "A", quantity: 1, from: W, to: W2 },
      receipt("A", 1, 0n),
    ]);
    expect(posting.locationIds).toEqual(["w"]);
  });
});

describe("StockPosting — les articles, frontières", () => {
  it("refuse deux entrées d'un article neuf dans deux unités différentes, dans la même écriture", () => {
    const posting = StockPosting.of([
      receipt("NEW", 1, 0n),
      { ...receipt("NEW", 1, 0n), unit: "gram", place: W2 },
    ]);
    expect(() => posting.newItems(new Map(), AT)).toThrow(StockUnitMismatchError);
  });

  it("une entrée au coût moyen crée l'article, et refuse une autre unité que celle de l'article", () => {
    const average: StockPostingLine = {
      kind: "entryAtAverage",
      reason: "count_adjust",
      itemRef: "SKU",
      quantity: 1,
      unit: "gram",
      place: W,
    };
    expect(
      StockPosting.of([average])
        .newItems(new Map(), AT)
        .map((item) => item.unit),
    ).toEqual(["gram"]);
    const known = new Map([["SKU", StockItem.register("SKU", "piece", AT)]]);
    expect(() => StockPosting.of([average]).newItems(known, AT)).toThrow(StockUnitMismatchError);
  });

  it("un déplacement d'un article jamais entré est refusé, même avec une entrée d'un autre article", () => {
    const move: StockPostingLine = {
      kind: "move",
      reason: "bin_move",
      itemRef: "GHOST",
      quantity: 1,
      from: W,
      to: W2,
    };
    expect(() => StockPosting.of([receipt("OTHER", 1, 0n), move]).newItems(new Map(), AT)).toThrow(
      UnknownStockItemError,
    );
  });

  it("ne recrée pas un article déjà connu", () => {
    const known = new Map([["SKU", StockItem.register("SKU", "piece", AT)]]);
    expect(StockPosting.of([receipt("SKU", 1, 0n)]).newItems(known, AT)).toEqual([]);
  });
});

describe("StockPosting — les signes et la valeur par motif", () => {
  const exit = (quantity: number, place: StockPlace = W): StockPostingLine => ({
    kind: "exit",
    reason: "supplier_return",
    itemRef: "SKU",
    quantity,
    place,
  });

  it("une sortie a un delta et une valeur négatifs ; une entrée, positifs", () => {
    const value = StockValue.empty("SKU");
    value.receive(4, 400n);
    const values = new Map([["SKU", value]]);
    const [out] = StockPosting.of([exit(1)]).settle(values, ids()).movements;
    expect(out?.delta).toBe(-1);
    expect(out?.valueMillicents).toBe(-100n);
    const [entered] = StockPosting.of([receipt("SKU", 1, 5n)]).settle(values, ids()).movements;
    expect(entered?.delta).toBe(1);
    expect(entered?.valueMillicents).toBe(5n);
  });

  it("les deux jambes d'un déplacement s'annulent, et la valeur de l'article ne bouge pas", () => {
    const value = StockValue.empty("SKU");
    value.receive(3, 1_000n);
    const legs = StockPosting.of([
      { kind: "move", reason: "bin_move", itemRef: "SKU", quantity: 2, from: W, to: W2 },
    ]).settle(new Map([["SKU", value]]), ids()).movements;
    expect(legs.map((leg) => leg.delta)).toEqual([-2, 2]);
    expect(legs.reduce((sum, leg) => sum + leg.valueMillicents, 0n)).toBe(0n);
    expect(legs[1]?.valueMillicents).toBe(667n);
    expect(value.toPersistence()).toMatchObject({ quantity: 3, valueMillicents: 1_000n });
  });

  it("déplacer toutes les pièces emporte toute la valeur, sans arrondi résiduel", () => {
    const value = StockValue.empty("SKU");
    value.receive(3, 1_000n);
    const legs = StockPosting.of([
      { kind: "move", reason: "bin_move", itemRef: "SKU", quantity: 3, from: W, to: W2 },
    ]).settle(new Map([["SKU", value]]), ids()).movements;
    expect(legs.map((leg) => leg.valueMillicents)).toEqual([-1_000n, 1_000n]);
  });

  it("déplacer plus que le stock de l'article est refusé, et la valeur n'a pas bougé", () => {
    const value = StockValue.empty("SKU");
    value.receive(1, 100n);
    const move: StockPostingLine = {
      kind: "move",
      reason: "bin_move",
      itemRef: "SKU",
      quantity: 2,
      from: W,
      to: W2,
    };
    expect(
      () => StockPosting.of([move]).settle(new Map([["SKU", value]]), ids()).movements,
    ).toThrow(StockValueShortageError);
    expect(value.toPersistence()).toMatchObject({ quantity: 1, valueMillicents: 100n });
  });

  it("chaque jambe porte son propre identifiant, et le lot par défaut est NONE", () => {
    const value = StockValue.empty("SKU");
    value.receive(2, 10n);
    const legs = StockPosting.of([
      { kind: "move", reason: "bin_move", itemRef: "SKU", quantity: 1, from: W, to: W2 },
    ]).settle(new Map([["SKU", value]]), ids()).movements;
    expect(legs.map((leg) => leg.id)).toEqual(["m1", "m2"]);
    expect(legs.map((leg) => leg.lotRef)).toEqual(["NONE", "NONE"]);
  });

  it("garde le lot demandé sur le mouvement", () => {
    const [entered] = StockPosting.of([{ ...receipt("SKU", 1, 0n), lotRef: "L7" }]).settle(
      new Map([["SKU", StockValue.empty("SKU")]]),
      ids(),
    ).movements;
    expect(entered?.lotRef).toBe("L7");
  });

  it("une entrée au coût moyen d'un article jamais valorisé écrit zéro", () => {
    const [entered] = StockPosting.of([
      {
        kind: "entryAtAverage",
        reason: "count_adjust",
        itemRef: "SKU",
        quantity: 2,
        unit: "piece",
        place: W,
      },
    ]).settle(new Map([["SKU", StockValue.empty("SKU")]]), ids()).movements;
    expect(entered).toMatchObject({ delta: 2, valueMillicents: 0n, reason: "count_adjust" });
  });

  it("deux sorties d'une même écriture se valorisent l'une après l'autre, et vident exactement", () => {
    const value = StockValue.empty("SKU");
    value.receive(3, 1_000n);
    const legs = StockPosting.of([exit(1, W), exit(2, W2)]).settle(
      new Map([["SKU", value]]),
      ids(),
    ).movements;
    expect(legs.reduce((sum, leg) => sum + leg.valueMillicents, 0n)).toBe(-1_000n);
    expect(value.toPersistence()).toMatchObject({ quantity: 0, valueMillicents: 0n });
  });

  it("refuse une ligne dont l'article n'a pas de valeur chargée", () => {
    expect(
      () => StockPosting.of([receipt("SKU", 1, 0n)]).settle(new Map(), ids()).movements,
    ).toThrow(UnknownStockItemError);
  });
});

/**
 * Régression : les lignes étaient valorisées dans l'ordre des verrous, si bien
 * qu'une sortie rangée avant l'entrée du même article butait sur une valeur
 * pas encore entrée.
 */
describe("StockPosting — une sortie rangée avant l'entrée du même article", () => {
  it("valorise l'entrée d'abord, et rend les mouvements dans l'ordre des verrous", () => {
    const posting = StockPosting.of([
      receipt("SKU", 2, 2_000n),
      { kind: "exit", reason: "write_off", itemRef: "SKU", quantity: 1, place: W2 },
    ]);
    const values = new Map([["SKU", StockValue.empty("SKU")]]);
    const movements = posting.settle(values, ids()).movements;
    expect(movements.map((movement) => movement.binId)).toEqual(["w-a1", "w-gen"]);
    expect(movements.map((movement) => movement.valueMillicents)).toEqual([-1_000n, 2_000n]);
  });
});

describe("StockPosting — une revalorisation", () => {
  const revaluation = (amountMillicents: bigint, quantity: number): StockPostingLine => ({
    kind: "revaluation",
    reason: "revaluation",
    itemRef: "SKU",
    place: W,
    quantity,
    amountMillicents,
  });
  const holding = (quantity: number, value: bigint) => {
    const held = StockValue.empty("SKU");
    held.receive(quantity, value);
    return new Map([["SKU", held]]);
  };

  it("écrit un mouvement sans pièce, et l'écart à côté ; les deux redonnent le montant", () => {
    const values = holding(4, 4_000n);
    const { movements, variances } = StockPosting.of([revaluation(1_001n, 10)]).settle(
      values,
      ids(),
    );
    expect(movements).toMatchObject([{ delta: 0, valueMillicents: 400n, reason: "revaluation" }]);
    expect(variances).toMatchObject([{ itemRef: "SKU", amountMillicents: 601n }]);
    expect(values.get("SKU")?.valueMillicents).toBe(4_400n);
  });

  it("n'écrit aucun mouvement de valeur nulle", () => {
    const { movements, variances } = StockPosting.of([revaluation(-900n, 3)]).settle(
      new Map([["SKU", StockValue.empty("SKU")]]),
      ids(),
    );
    expect(movements).toEqual([]);
    expect(variances).toMatchObject([{ amountMillicents: -900n }]);
  });

  it("ne crée pas d'article : elle revalorise ce qui est déjà entré", () => {
    expect(() => StockPosting.of([revaluation(1n, 1)]).newItems(new Map(), new Date(0))).toThrow(
      UnknownStockItemError,
    );
  });
});
