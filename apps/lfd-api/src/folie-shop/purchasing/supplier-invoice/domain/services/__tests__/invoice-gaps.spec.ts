import { figuresOf } from "../../entities/__tests__/invoice-fixtures.js";
import { awaitsReceipt, imputeToReceipts } from "../invoice-figures.js";
import { gapsOf } from "../invoice-gaps.js";

const LINE = {
  pieces: 10,
  unitPriceMinor: 450,
  orderedUnitPriceMinor: 450,
  received: 10,
  invoicedBefore: 0,
};

describe("gapsOf — le rapprochement d'une ligne", () => {
  it("rien à dire quand commandé, reçu et facturé s'accordent", () => {
    expect(gapsOf(LINE)).toEqual([]);
  });

  it("nomme ce qui est facturé sans être reçu, au plus la ligne", () => {
    expect(gapsOf({ ...LINE, received: 4 })).toEqual([
      { kind: "unreceived", pieces: 6, unitGapMinor: null },
    ]);
    expect(gapsOf({ ...LINE, received: 4, invoicedBefore: 30 })).toEqual([
      { kind: "unreceived", pieces: 10, unitGapMinor: null },
    ]);
  });

  it("nomme ce qui est reçu et que personne n'a facturé, factures validées comprises", () => {
    expect(gapsOf({ ...LINE, received: 40, invoicedBefore: 12 })).toEqual([
      { kind: "uninvoiced", pieces: 18, unitGapMinor: null },
    ]);
  });

  it("un prix différent vaut pour toute la ligne, à la hausse comme à la baisse", () => {
    expect(gapsOf({ ...LINE, unitPriceMinor: 490 })).toEqual([
      { kind: "price", pieces: 10, unitGapMinor: 40 },
    ]);
    expect(gapsOf({ ...LINE, unitPriceMinor: 0 })).toEqual([
      { kind: "price", pieces: 10, unitGapMinor: -450 },
    ]);
  });
});

describe("imputeToReceipts — les pièces facturées, dans l'ordre des réceptions", () => {
  const { receipts } = figuresOf([
    ["r1", 6],
    ["r2", 4],
    ["r3", 5],
  ]);

  it.each([
    [
      0,
      8,
      [
        ["r1", 6],
        ["r2", 2],
      ],
    ],
    [6, 3, [["r2", 3]]],
    [
      8,
      7,
      [
        ["r2", 2],
        ["r3", 5],
      ],
    ],
    [10, 9, [["r3", 5]]],
    [15, 2, []],
  ] as const)(
    "après %i pièces déjà facturées, %i s'imputent",
    (invoicedBefore, pieces, expected) => {
      expect(imputeToReceipts(pieces, { receipts, invoicedBefore })).toEqual(
        expected.map(([receiptId, taken]) => ({ receiptId, pieces: taken })),
      );
    },
  );
});

describe("awaitsReceipt — des pièces doivent-elles encore arriver ?", () => {
  it("le reste d'une commande passée, oui ; d'une commande soldée, non", () => {
    expect(awaitsReceipt(figuresOf([["r1", 8]]))).toBe(true);
    expect(awaitsReceipt(figuresOf([["r1", 8]], { orderStatus: "closed" }))).toBe(false);
    expect(awaitsReceipt(figuresOf([["r1", 10]]))).toBe(false);
  });

  it("un conteneur en chemin, oui, même pour une commande soldée", () => {
    expect(awaitsReceipt(figuresOf([["r1", 8]], { orderStatus: "closed", enRoute: 2 }))).toBe(true);
  });
});
