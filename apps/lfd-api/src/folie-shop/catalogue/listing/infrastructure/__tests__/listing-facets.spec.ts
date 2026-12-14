import { CorruptedRecordError } from "../../../../../platform/database/json-columns.js";
import { facetsOf } from "../listing-facets.js";
import type { FacetRow } from "../listing-sql.js";

function row(
  facet: FacetRow["facet"],
  value: string | null,
  products: number,
  extra: Partial<FacetRow> = {},
): FacetRow {
  return {
    facet,
    value,
    products,
    rank: null,
    name: null,
    hex: null,
    low: null,
    high: null,
    ...extra,
  };
}

describe("facetsOf — les comptes de chaque filtre, dans l'ordre de l'écran", () => {
  it("range les tailles par grille, les fibres et les coupes par leur liste, couleurs et formats par libellé", () => {
    const facets = facetsOf([
      row("total", null, 7),
      row("size", "L", 2, { rank: 3 }),
      row("size", "S", 5, { rank: 1 }),
      row("colour", "c-vert", 1, { name: { fr: "Vert" }, hex: "#00AA00" }),
      row("colour", "c-blanc", 3, { name: { fr: "Blanc" }, hex: "#FFFFFF" }),
      row("fibre", "polyester", 1),
      row("fibre", "cotton", 6),
      row("format", "45 cl", 1),
      row("format", "30 cl", 2),
      row("fit", "oversized", 1),
      row("fit", "fitted", 2),
      row("price", null, 7, { low: 1200, high: 4500 }),
    ]);

    expect(facets.sizes).toEqual([
      { value: "S", products: 5 },
      { value: "L", products: 2 },
    ]);
    expect(facets.colours.map((count) => count.value.name.fr)).toEqual(["Blanc", "Vert"]);
    expect(facets.fibres).toEqual([
      { value: { code: "cotton", label: "coton" }, products: 6 },
      { value: { code: "polyester", label: "polyester" }, products: 1 },
    ]);
    expect(facets.formats.map((count) => count.value)).toEqual(["30 cl", "45 cl"]);
    expect(facets.fits.map((count) => count.value.code)).toEqual(["fitted", "oversized"]);
    expect(facets.price).toEqual({ minCents: 1200, maxCents: 4500 });
  });

  it("rend une fourchette vide quand aucun produit ne reste", () => {
    expect(facetsOf([row("total", null, 0), row("price", null, 0)]).price).toBeNull();
  });

  it("refuse une fibre hors de la liste : la ligne est corrompue", () => {
    expect(() => facetsOf([row("fibre", "kevlar", 1)])).toThrow(CorruptedRecordError);
  });

  // Un filtre qui exclut tout laisse le total et la fourchette à zéro produit :
  // aucune facette ne doit inventer une valeur.
  it("rend des listes vides et pas de fourchette quand un filtre exclut tout", () => {
    expect(facetsOf([row("total", null, 0), row("price", null, 0)])).toEqual({
      sizes: [],
      colours: [],
      fibres: [],
      formats: [],
      fits: [],
      price: null,
    });
    expect(facetsOf([])).toMatchObject({ sizes: [], price: null });
  });

  // Un prix de 0 € est publiable : une fourchette de 0 à 0 est une réponse,
  // pas une absence (un `!low` la confondrait avec `null`).
  it("garde une fourchette dont le bas vaut 0", () => {
    expect(facetsOf([row("price", null, 2, { low: 0, high: 0 })]).price).toEqual({
      minCents: 0,
      maxCents: 0,
    });
  });

  it("ne rend pas de fourchette dont un bord manque", () => {
    expect(facetsOf([row("price", null, 1, { low: 100, high: null })]).price).toBeNull();
    expect(facetsOf([row("price", null, 1, { low: null, high: 100 })]).price).toBeNull();
  });

  // Deux tailles de même rang (grilles différentes) : le code les départage,
  // sinon l'ordre suit celui de la base et change d'un appel à l'autre.
  it("départage par le code deux tailles de même rang, quel que soit l'ordre reçu", () => {
    const a = row("size", "M", 1, { rank: 2 });
    const b = row("size", "L", 1, { rank: 2 });
    expect(facetsOf([a, b]).sizes.map((count) => count.value)).toEqual(["L", "M"]);
    expect(facetsOf([b, a]).sizes.map((count) => count.value)).toEqual(["L", "M"]);
  });

  it("refuse une valeur absente là où une valeur est exigée : la ligne est corrompue", () => {
    expect(() => facetsOf([row("size", null, 1, { rank: 1 })])).toThrow(CorruptedRecordError);
    expect(() => facetsOf([row("format", null, 1)])).toThrow(CorruptedRecordError);
    expect(() => facetsOf([row("fit", "baggy", 1)])).toThrow(CorruptedRecordError);
    expect(() =>
      facetsOf([row("colour", "c-vert", 1, { name: { fr: "Vert" }, hex: null })]),
    ).toThrow(CorruptedRecordError);
  });
});
