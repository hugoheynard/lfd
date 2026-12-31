import {
  matchesSearchText,
  matchWord,
  normalizeSearchText,
  searchBy,
  searchTermsOf,
  searchWordsOf,
  typoBudget,
} from "../text-search.js";

describe("text-search", () => {
  it("ôte casse, accents et ponctuation", () => {
    expect(normalizeSearchText("  Crème-BRÛLÉE, 6 parts ")).toBe("creme brulee 6 parts");
    expect(searchWordsOf("Mini-croissant")).toEqual(["mini", "croissant"]);
    expect(searchWordsOf("—")).toEqual([]);
  });

  it("coupe aux espaces seules pour une recherche en SQL : un `_` reste un caractère", () => {
    expect(searchTermsOf("  Léa   CH_LET ")).toEqual(["lea", "ch_let"]);
    expect(searchTermsOf("  ")).toEqual([]);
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

describe("searchBy", () => {
  const clients = [
    { name: "Café des Arts", city: "Méribel", order: "CMD-2031" },
    { name: "Carte Blanche", city: "Val d'Isère", order: "CMD-2032" },
    { name: "La Tarte", city: null, order: "CMD-2033" },
  ];
  const found = (query: string) =>
    searchBy(clients, query, ({ name, city, order }) => [name, city, order]).map(
      ({ name }) => name,
    );

  it("rend la liste telle quelle sans saisie", () => {
    expect(searchBy(clients, "  ", () => [])).toBe(clients);
  });

  it("cherche chaque mot, sans casse ni accents, tous champs confondus", () => {
    expect(found("ARTS meribel")).toEqual(["Café des Arts"]);
    expect(found("isere")).toEqual(["Carte Blanche"]);
    expect(found("arts isere")).toEqual([]);
  });

  it("ne rend les approchés que si rien ne répond exactement", () => {
    expect(found("tarte")).toEqual(["La Tarte"]);
    expect(found("merible")).toEqual(["Café des Arts"]);
  });

  it("n'approche jamais un numéro", () => {
    expect(found("2031")).toEqual(["Café des Arts"]);
    expect(found("CMD-2039")).toEqual([]);
  });

  it("cherche une ponctuation seule telle quelle", () => {
    expect(found("'")).toEqual(["Carte Blanche"]);
  });

  it("juge un seul élément pour un prédicat", () => {
    expect(matchesSearchText("eclari", ["Éclair", null])).toBe(true);
    expect(matchesSearchText("", [])).toBe(true);
    expect(matchesSearchText("tourte", ["Éclair", undefined])).toBe(false);
  });
});
