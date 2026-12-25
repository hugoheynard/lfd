import {
  departedOf,
  movedShareOf,
  offeredAmong,
  paidIn,
  servedLinesOf,
  sharedOnNote,
  takenFrom,
  withOfferedShare,
} from "../offered-share.js";

/**
 * La part offerte du livré (`plan-une-seule-bouteille.md`, U5) : 2 cidres payés et 3
 * offerts, sur deux lignes du même article.
 */

const LINES = [
  { sku: "GAL", quantity: 3 },
  { sku: "CID", quantity: 2, gift: false },
  { sku: "CID", quantity: 3, gift: true },
];
const cider = (quantity: number, offered?: number) => ({
  sku: "CID",
  quantity,
  ...(offered === undefined ? {} : { offered }),
});

describe("les payées sont servies d'abord", () => {
  it.each([
    [5, [2, 3]],
    [4, [2, 2]],
    [2, [2, 0]],
    [1, [1, 0]],
    [0, [0, 0]],
  ])("%i parties", (quantity, [paid, offered]) => {
    const { quantities, over } = servedLinesOf(LINES, [cider(quantity)]);
    expect(quantities).toEqual([0, paid, offered]);
    expect(over).toBeNull();
  });

  it("la part offerte dite l'emporte : 4 parties dont 3 offertes, 1 payée", () => {
    expect(servedLinesOf(LINES, [cider(4, 3)]).quantities).toEqual([0, 1, 3]);
  });

  it("nomme l'article qui déborde, en tout ou dans l'une de ses parts", () => {
    expect(servedLinesOf(LINES, [cider(6)]).over).toBe("CID");
    expect(servedLinesOf(LINES, [cider(4, 1)]).over).toBe("CID");
  });

  it("ne marque que les articles payés ET offerts", () => {
    expect(withOfferedShare(LINES, [{ sku: "GAL", quantity: 3 }, cider(5)])).toEqual([
      { sku: "GAL", quantity: 3 },
      cider(5, 3),
    ]);
    const before = [{ sku: "CID", quantity: 3, gift: true }];
    expect(withOfferedShare(before, [cider(2)])).toEqual([cider(2)]);
    expect(servedLinesOf(before, [cider(2)]).quantities).toEqual([2]);
  });
});

describe("un remplacement retire du payé, puis de l'offert", () => {
  it.each([
    [1, cider(4, 3), {}],
    [2, cider(3, 3), {}],
    [3, cider(2, 2), { offered: 1 }],
    [5, cider(0, 0), { offered: 3 }],
  ])("%i remplacées", (taken, left, emptied) => {
    expect(takenFrom(cider(5, 3), taken)).toEqual(left);
    expect(offeredAmong(cider(5, 3), taken)).toEqual(emptied);
  });

  it("un geste ne porte que sur les payées", () => {
    expect(paidIn(cider(5, 3))).toBe(2);
    expect(paidIn(cider(5))).toBe(5);
  });
});

describe("un livré corrigé part du bon remis", () => {
  const ORDERED = { paid: 2, offered: 3 };

  it.each([
    ["moins : les offertes manquent d'abord", { paid: 2, offered: 3 }, 4, { paid: 2, offered: 2 }],
    [
      "🔴 une payée déjà remplacée ne revient pas",
      { paid: 1, offered: 3 },
      3,
      { paid: 1, offered: 2 },
    ],
    ["plus : les payées reviennent d'abord", { paid: 1, offered: 0 }, 3, { paid: 2, offered: 1 }],
    ["autant : rien ne bouge", { paid: 1, offered: 3 }, 4, { paid: 1, offered: 3 }],
  ])("%s", (_case, onNote, quantity, expected) => {
    expect(movedShareOf(onNote, ORDERED, quantity)).toEqual(expected);
  });

  it("un bon dont toutes les payées sont remplacées reste partagé", () => {
    const note = [cider(0), { ...cider(3), gift: true }];
    expect(departedOf(note)).toEqual([cider(3, 3)]);
    expect(sharedOnNote(LINES, note, [cider(3)])).toEqual([cider(3, 3)]);
  });
});
