import { UnknownPackingListRowError } from "../../errors/packing-list-errors.js";
import { matchPackingList, type MatchedRow } from "../match-packing-list.js";
import { correction, index, row } from "./packing-list-fixtures.js";

const shares = (matched: MatchedRow | undefined) =>
  matched?.allocations.map(({ item, pieces }) => [item.orderItemId, pieces]);

describe("matchPackingList", () => {
  it("impute dans l'ordre des commandes, d'une ligne à l'autre", () => {
    const rows = [row({ line: 2, pieces: "50" }), row({ line: 3, pieces: "30" })];
    const [first, second] = matchPackingList(rows, index(), []);
    expect(shares(first)).toEqual([["mug-old", 50]]);
    expect(shares(second)).toEqual([
      ["mug-old", 10],
      ["mug-new", 20],
    ]);
  });

  it("une ligne qui dépasse est un problème entier, et laisse le reste aux suivantes", () => {
    const rows = [row({ line: 2, pieces: "101" }), row({ line: 3, pieces: "100" })];
    const [first, second] = matchPackingList(rows, index(), []);
    expect(first).toMatchObject({ outcome: "problem", problem: "exceeds_order", sku: "MUG" });
    expect(first?.allocations).toEqual([]);
    expect(second?.outcome).toBe("matched");
  });

  it.each([
    ["carton_missing", { carton: "" }],
    ["pieces_invalid", { pieces: "12.5" }],
    ["pieces_invalid", { pieces: "0" }],
    ["pieces_invalid", { pieces: "" }],
    ["article_unknown", { code: "VASE" }],
    ["article_ambiguous", { code: "", supplierReference: "NB-T1" }],
  ])("nomme le problème %s", (problem, overrides) => {
    const [matched] = matchPackingList([row(overrides)], index(), []);
    expect(matched).toMatchObject({ outcome: "problem", problem });
    expect(matched?.message).not.toBeNull();
  });

  it("applique les corrections : article, pièces, carton", () => {
    const broken = row({ carton: "", pieces: "douze", code: "VASE" });
    const fixed = correction({ sku: "tee-s", pieces: 12, carton: "C9" });
    const [matched] = matchPackingList([broken], index(), [fixed]);
    expect(matched).toMatchObject({ outcome: "matched", sku: "TEE-S", pieces: 12, carton: "C9" });
  });

  it("une ligne écartée ne consomme rien, même illisible", () => {
    const rows = [row({ line: 2, pieces: "TOTAL" }), row({ line: 3, pieces: "100" })];
    const matched = matchPackingList(rows, index(), [correction({ discarded: true })]);
    expect(matched.map(({ outcome }) => outcome)).toEqual(["discarded", "matched"]);
  });

  it("refuse une correction d'un SKU hors commande, et d'une ligne absente", () => {
    const [matched] = matchPackingList([row()], index(), [correction({ sku: "VASE" })]);
    expect(matched?.problem).toBe("article_unknown");
    expect(() => matchPackingList([row()], index(), [correction({ line: 9 })])).toThrow(
      UnknownPackingListRowError,
    );
  });
});
