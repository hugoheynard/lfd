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
