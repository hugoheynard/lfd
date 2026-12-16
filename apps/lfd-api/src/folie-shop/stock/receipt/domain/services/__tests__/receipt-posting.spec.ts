import type { ValuedLine } from "../../entities/valued-receipt.js";
import { QuarantineUnresolvedError } from "../../errors/receipt-errors.js";
import { receiptPostingLines } from "../receipt-posting.js";

const places = {
  receiving: { locationId: "w", binId: "w-gen" },
  quarantine: { locationId: "q", binId: "q-1" },
};
const line = (overrides: Partial<ValuedLine>): ValuedLine => ({
  lineId: "l-1",
  orderItemId: "it-1",
  sku: "MUG",
  attached: false,
  good: 2,
  damaged: 1,
  unitPriceMinor: 1,
  goodsMillicents: 90n,
  landedMillicents: 10n,
  ...overrides,
});

describe("les mouvements d'une réception", () => {
  it("partage la valeur de la ligne entre le bon et l'abîmé, au plus fort reste", () => {
    expect(receiptPostingLines([line({})], [], places)).toEqual([
      {
        kind: "entry",
        reason: "receipt",
        itemRef: "MUG",
        unit: "piece",
        quantity: 2,
        place: places.receiving,
        valueMillicents: 67n,
      },
      {
        kind: "entry",
        reason: "receipt_damaged",
        itemRef: "MUG",
        unit: "piece",
        quantity: 1,
        place: places.quarantine,
        valueMillicents: 33n,
      },
    ]);
  });

  it("n'écrit aucun mouvement de zéro pièce", () => {
    const lines = receiptPostingLines([line({ damaged: 0 }), line({ good: 0 })], [], places);
    expect(lines.map(({ quantity }) => quantity)).toEqual([2, 1]);
    expect(lines).toMatchObject([{ valueMillicents: 100n }, { valueMillicents: 100n }]);
  });

  it("le hors commande entre au coût moyen, l'abîmé en quarantaine", () => {
    const offOrder = [{ sku: "TEE", good: 1, damaged: 2, offOrder: true }];
    expect(receiptPostingLines([], offOrder, places)).toMatchObject([
      { kind: "entryAtAverage", reason: "receipt", quantity: 1, place: places.receiving },
      { kind: "entryAtAverage", reason: "receipt_damaged", quantity: 2, place: places.quarantine },
    ]);
  });

  it("ne laisse pas tomber l'abîmé quand la quarantaine manque", () => {
    const without = { ...places, quarantine: null };
    expect(() => receiptPostingLines([line({})], [], without)).toThrow(QuarantineUnresolvedError);
  });
});

describe("les mouvements d'une réception, aux bornes", () => {
  const entered = (lines: readonly ValuedLine[]) =>
    receiptPostingLines(lines, [], places).reduce(
      (sum, entry) => sum + ("valueMillicents" in entry ? entry.valueMillicents : 0n),
      0n,
    );

  /** Le bon et l'abîmé se partagent la ligne : à eux deux, jamais un millicentime de plus ou de moins. */
  it("redonne exactement la valeur de la ligne, pour tout partage bon / abîmé", () => {
    for (const [goods, landed] of [
      [0n, 0n],
      [1n, 0n],
      [0n, 1n],
      [100n, 7n],
      [999_999_999_999n, 1n],
      [4_154_357_459_372n, 333n],
    ] as const) {
      for (const [good, damaged] of [
        [1, 1],
        [2, 1],
        [1, 2],
        [7, 3],
        [1, 999],
        [1_000_000, 1],
      ] as const) {
        const value = line({ good, damaged, goodsMillicents: goods, landedMillicents: landed });
        expect(entered([value])).toBe(goods + landed);
      }
    }
  });

  it("un millicentime qui ne se partage pas va au bon, pas à l'abîmé", () => {
    const entries = receiptPostingLines(
      [line({ good: 1, damaged: 1, goodsMillicents: 1n, landedMillicents: 0n })],
      [],
      places,
    );
    expect(entries).toMatchObject([
      { reason: "receipt", valueMillicents: 1n },
      { reason: "receipt_damaged", valueMillicents: 0n },
    ]);
  });

  it("une ligne gratuite entre quand même, à zéro, bon et abîmé", () => {
    const entries = receiptPostingLines(
      [line({ goodsMillicents: 0n, landedMillicents: 0n })],
      [],
      places,
    );
    expect(entries).toMatchObject([
      { reason: "receipt", quantity: 2, valueMillicents: 0n },
      { reason: "receipt_damaged", quantity: 1, valueMillicents: 0n },
    ]);
  });

  it("un abîmé payé entre tout entier en quarantaine, un bon seul n'en demande pas", () => {
    const onlyDamaged = receiptPostingLines([line({ good: 0, damaged: 3 })], [], places);
    expect(onlyDamaged).toMatchObject([
      { reason: "receipt_damaged", quantity: 3, valueMillicents: 100n },
    ]);
    const without = { ...places, quarantine: null };
    expect(receiptPostingLines([line({ damaged: 0 })], [], without)).toHaveLength(1);
    const offOrder = [{ sku: "TEE", good: 2, damaged: 0, offOrder: true }];
    expect(receiptPostingLines([], offOrder, without)).toHaveLength(1);
    const offOrderDamaged = [{ sku: "TEE", good: 2, damaged: 1, offOrder: true }];
    expect(() => receiptPostingLines([], offOrderDamaged, without)).toThrow(
      QuarantineUnresolvedError,
    );
  });

  it("rien de compté, rien d'écrit ; les lignes commandées passent avant le hors commande", () => {
    expect(receiptPostingLines([line({ good: 0, damaged: 0 })], [], places)).toEqual([]);
    const offOrder = [{ sku: "TEE", good: 1, damaged: 0, offOrder: true }];
    const entries = receiptPostingLines([line({ damaged: 0 })], offOrder, places);
    expect(entries.map((entry) => entry.kind)).toEqual(["entry", "entryAtAverage"]);
  });
});
