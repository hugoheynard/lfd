import type { ListingFilters, ListingScope } from "../../../channels/listing.reader.js";
import { conditions, pageQuery } from "../listing-sql.js";

const NO_FILTER: ListingFilters = {
  sizeCodes: [],
  colourIds: [],
  fibres: [],
  formats: [],
  fits: [],
  minPriceCents: null,
  maxPriceCents: null,
};

const INT4_MAX = 2147483647;

describe("conditions — les filtres d'une liste", () => {
  // Une liste vide ne filtre pas : une `= ANY('{}')` rendrait zéro produit.
  it("ne lie que la fourchette de prix quand aucune valeur n'est cochée, ouverte aux deux bouts", () => {
    expect(conditions(NO_FILTER).values).toEqual([0, INT4_MAX]);
  });

  it("garde 0 comme borne basse posée, pas comme une absence", () => {
    expect(conditions({ ...NO_FILTER, minPriceCents: 0, maxPriceCents: 0 }).values).toEqual([0, 0]);
  });

  // Le compte d'une valeur applique tous les autres filtres, pas le sien.
  it("omet le filtre exclu, et lui seul", () => {
    const filters: ListingFilters = { ...NO_FILTER, sizeCodes: ["M"], colourIds: ["c-vert"] };
    expect(conditions(filters).values).toEqual([["M"], ["c-vert"], 0, INT4_MAX]);
    expect(conditions(filters, "size").values).toEqual([["c-vert"], 0, INT4_MAX]);
    expect(conditions(filters, "price").values).toEqual([["M"], ["c-vert"]]);
  });
});

describe("pageQuery — l'ordre d'une page", () => {
  const scopes: readonly ListingScope[] = [
    { kind: "category", categoryId: "cat-1", sort: "newest" },
    { kind: "category", categoryId: "cat-1", sort: "price_asc" },
    { kind: "category", categoryId: "cat-1", sort: "price_desc" },
    { kind: "collection", collectionId: "col-1", sort: "chosen" },
  ];

  // Prix égaux ou positions égales : sans dernier critère, la page change
  // d'un appel à l'autre et un produit saute ou se répète d'une page à l'autre.
  it.each(scopes)("le tri de $sort se termine par l'identifiant du produit", (scope) => {
    const sql = pageQuery(scope, NO_FILTER, { offset: 0, limit: 10 }).sql;
    const order = sql.slice(sql.indexOf("ORDER BY"), sql.indexOf("LIMIT"));
    expect(order.trim()).toMatch(/m\."product_id" DESC$/);
  });

  it("lie le décalage et la taille de la page", () => {
    const scope: ListingScope = { kind: "category", categoryId: "cat-1", sort: "newest" };
    const { values } = pageQuery(scope, NO_FILTER, { offset: 40, limit: 20 });
    expect(values.slice(-2)).toEqual([20, 40]);
  });
});
