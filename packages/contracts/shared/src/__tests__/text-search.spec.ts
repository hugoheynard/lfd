import { matchWord, normalizeSearchText, searchWordsOf, typoBudget } from "../text-search.js";

describe("text-search", () => {
  it("ôte casse, accents et ponctuation", () => {
    expect(normalizeSearchText("  Crème-BRÛLÉE, 6 parts ")).toBe("creme brulee 6 parts");
    expect(searchWordsOf("Mini-croissant")).toEqual(["mini", "croissant"]);
    expect(searchWordsOf("—")).toEqual([]);
  });

  it("n'accorde aucune faute avant quatre lettres, puis une, puis deux dès huit", () => {
    expect([3, 4, 7, 8].map(typoBudget)).toEqual([0, 1, 1, 2]);
  });

  it.each([
    ["issan", "exact"],
    ["croisant", "approximate"],
    ["corissant", "approximate"],
    ["crosi", "approximate"],
    ["baguette", "none"],
    ["cra", "none"],
  ] as const)("« %s » contre « croissant » : %s", (typed, expected) => {
    expect(matchWord(typed, ["croissant"])).toBe(expected);
  });
});
