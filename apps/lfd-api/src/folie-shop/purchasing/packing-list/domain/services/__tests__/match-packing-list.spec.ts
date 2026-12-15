import { UnknownPackingListRowError } from "../../errors/packing-list-errors.js";
import { matchPackingList, type MatchedRow } from "../match-packing-list.js";
import { shippable } from "../../../../shipment/domain/entities/__tests__/shipment-fixtures.js";
import { ArticleIndex } from "../article-index.js";
import { ARTICLES, correction, index, row } from "./packing-list-fixtures.js";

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

describe("matchPackingList : quantités, cartons, doublons", () => {
  it.each([["-3"], ["1 000"], ["1,5"], ["+5"], ["1e3"], ["12345678"], ["douze"], [" "]])(
    "refuse « %s » pièces",
    (pieces) => {
      const [matched] = matchPackingList([row({ pieces })], index(), []);
      expect(matched).toMatchObject({
        outcome: "problem",
        problem: "pieces_invalid",
        pieces: null,
      });
      expect(matched?.allocations).toEqual([]);
    },
  );

  it.each([
    ["1", 1],
    ["007", 7],
    ["60", 60],
  ])("lit « %s » pièces comme %s", (pieces, expected) => {
    const [matched] = matchPackingList([row({ pieces })], index(), []);
    expect(matched).toMatchObject({ outcome: "matched", pieces: expected });
  });

  it("un numéro de carton va jusqu'à 64 caractères, pas plus, et se nettoie à la correction", () => {
    const [ok, tooLong, blank] = matchPackingList(
      [
        row({ line: 2, carton: "c".repeat(64), pieces: "1" }),
        row({ line: 3, carton: "c".repeat(65), pieces: "1" }),
        row({ line: 4, carton: "C1", pieces: "1" }),
      ],
      index(),
      [correction({ line: 4, carton: "   " })],
    );
    expect(ok?.outcome).toBe("matched");
    expect(tooLong).toMatchObject({ outcome: "problem", problem: "carton_missing" });
    expect(blank).toMatchObject({ outcome: "problem", problem: "carton_missing" });
  });

  // Les pièces corrigées à zéro ne sont pas « aucune correction » : zéro
  // est une saisie, et elle est refusée.
  it("une correction à zéro pièce est refusée, pas ignorée au profit du fichier", () => {
    const [matched] = matchPackingList([row({ pieces: "10" })], index(), [
      correction({ pieces: 0 }),
    ]);
    expect(matched).toMatchObject({ outcome: "problem", problem: "pieces_invalid" });
    const [fractional] = matchPackingList([row()], index(), [correction({ pieces: 1.5 })]);
    expect(fractional?.problem).toBe("pieces_invalid");
  });

  it("une commande déjà toute en conteneur est sautée, la suivante prend les pièces", () => {
    const articles = new ArticleIndex(ARTICLES, [
      shippable({ orderItemId: "mug-old", sku: "MUG", ordered: 100, shippedElsewhere: 100 }),
      shippable({ orderItemId: "mug-new", sku: "MUG", ordered: 40 }),
    ]);
    const [matched, over] = matchPackingList(
      [row({ line: 2, pieces: "30" }), row({ line: 3, pieces: "11" })],
      articles,
      [],
    );
    expect(shares(matched)).toEqual([["mug-new", 30]]);
    expect(over).toMatchObject({ problem: "exceeds_order" });
    expect(over?.message).toContain("10 restent");
  });

  it("le même SKU deux fois dans le fichier consomme le reste une seule fois au total", () => {
    const rows = [
      row({ line: 2, carton: "C1", pieces: "60" }),
      row({ line: 3, carton: "C2", pieces: "40" }),
      row({ line: 4, carton: "C3", pieces: "1" }),
    ];
    const [first, second, third] = matchPackingList(rows, index(), []);
    expect(shares(first)).toEqual([["mug-old", 60]]);
    expect(shares(second)).toEqual([["mug-new", 40]]);
    expect(third).toMatchObject({ outcome: "problem", problem: "exceeds_order" });
    expect(third?.message).toContain("0 restent");
  });

  it("une correction d'article lève l'ambiguïté, quelle que soit la casse du SKU", () => {
    const ambiguous = row({ code: "", supplierReference: "NB-T1" });
    expect(matchPackingList([ambiguous], index(), [])[0]?.problem).toBe("article_ambiguous");
    const [fixed] = matchPackingList([ambiguous], index(), [correction({ sku: "tee-m" })]);
    expect(fixed).toMatchObject({ outcome: "matched", sku: "TEE-M" });
  });

  it("une ligne écartée peut viser un code inconnu, un carton vide, des pièces absurdes", () => {
    const junk = row({ code: "TOTAL", carton: "", pieces: "n/a" });
    const [matched] = matchPackingList([junk], index(), [correction({ discarded: true })]);
    expect(matched).toMatchObject({ outcome: "discarded", problem: null, allocations: [] });
  });
});
