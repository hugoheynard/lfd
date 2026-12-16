import { StockValue } from "../../../../ledger/domain/entities/stock-value.js";
import { ShelfBook, type Shelf } from "../../../../shelf/domain/shelf-book.js";
import { ApprovalThreshold } from "../../../../approval/domain/entities/approval-threshold.js";
import { countAdjustments } from "../count-posting.js";
import { absoluteValue, valuedGaps } from "../gap-valuation.js";

const shelf = (binId: string, holdings: Shelf["holdings"], sku = "TEE"): Shelf => ({
  ...{ binId, binCode: binId.toUpperCase(), founding: binId === "g", sku, corrections: 0 },
  holdings,
});

/** Ce que l'imputation écrit : le genre, l'emplacement, l'adresse, les pièces. */
const written = (book: ShelfBook, gaps: readonly { binId: string; sku: string; delta: number }[]) =>
  countAdjustments("w", gaps, book).map((line) =>
    line.kind === "move" ? [] : [line.kind, line.place.locationId, line.place.binId, line.quantity],
  );

describe("countAdjustments — les bords de l'imputation", () => {
  it("des pièces dans un carton plus nombreuses que le physique ne rendent jamais une sortie négative", () => {
    const book = new ShelfBook([
      shelf("g", [
        { locationId: "w", onHand: 3, picked: 5 },
        { locationId: "o", onHand: 4, picked: 0 },
      ]),
    ]);
    expect(written(book, [{ binId: "g", sku: "TEE", delta: -2 }])).toEqual([["exit", "o", "g", 2]]);
  });

  it("chaque écart s'impute à sa propre étagère, dans l'ordre où on les donne", () => {
    const book = new ShelfBook([
      shelf("g", [{ locationId: "w", onHand: 1, picked: 0 }]),
      shelf("a", [
        { locationId: "w", onHand: 5, picked: 0 },
        { locationId: "o", onHand: 5, picked: 0 },
      ]),
    ]);
    expect(
      written(book, [
        { binId: "a", sku: "TEE", delta: -6 },
        { binId: "g", sku: "TEE", delta: -1 },
      ]),
    ).toEqual([
      ["exit", "w", "a", 5],
      ["exit", "o", "a", 1],
      ["exit", "w", "g", 1],
    ]);
  });

  it("une pièce en trop sur une étagère que seul l'en-ligne occupe va quand même à l'entrepôt", () => {
    const book = new ShelfBook([shelf("g", [{ locationId: "o", onHand: 4, picked: 0 }])]);
    expect(written(book, [{ binId: "g", sku: "TEE", delta: 1 }])).toEqual([
      ["entryAtAverage", "w", "g", 1],
    ]);
  });
});

describe("valuedGaps — un article dont le stock est tombé à zéro", () => {
  const values = new Map([
    [
      "SOLD",
      StockValue.rehydrate({
        ...{ itemRef: "SOLD", quantity: 0, valueMillicents: 0n },
        lastAverageMillicents: 250n,
      }),
    ],
  ]);
  const gap = (delta: number) => ({ binId: "b", sku: "SOLD", delta });

  it("se pèse au dernier coût moyen connu, et n'est pas « inconnu »", () => {
    const weighed = valuedGaps([gap(2), gap(-2)], values);
    expect(weighed.map((one) => one.valueMillicents)).toEqual([500n, -500n]);
    expect(weighed.map((one) => one.unvalued)).toEqual([false, false]);
    expect(absoluteValue(weighed)).toBe(1_000n);
  });

  it("sans écart, rien ne pèse", () => {
    expect(absoluteValue([])).toBe(0n);
  });
});

describe("le seuil contre la valeur des écarts — les deux côtés de la frontière", () => {
  // Cent pièces à cent centimes pièce : un écart d'une pièce pèse 100 000 millicentimes.
  const values = new Map([
    [
      "TEE",
      StockValue.rehydrate({
        ...{ itemRef: "TEE", quantity: 100, valueMillicents: 10_000_000n },
        lastAverageMillicents: null,
      }),
    ],
  ]);
  const weight = (...deltas: number[]) =>
    absoluteValue(
      valuedGaps(
        deltas.map((delta) => ({ binId: "b", sku: "TEE", delta })),
        values,
      ),
    );
  const threshold = (cents: number) => {
    const set = ApprovalThreshold.unset();
    set.change(cents, "ana", new Date(0));
    return set;
  };

  it("un plus et un moins pèsent ensemble : +1 −1 vaut deux pièces, pas zéro", () => {
    expect(weight(1, -1)).toBe(200_000n);
    expect(threshold(199).requiresApproval(weight(1, -1))).toBe(true);
    expect(threshold(200).requiresApproval(weight(1, -1))).toBe(false);
  });

  it("un seuil réglé à zéro laisse passer un écart sans valeur, un seuil non réglé non", () => {
    expect(threshold(0).requiresApproval(0n)).toBe(false);
    expect(threshold(0).requiresApproval(1n)).toBe(true);
    expect(ApprovalThreshold.unset().requiresApproval(0n)).toBe(true);
  });
});
