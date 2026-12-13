import { combinationKey, NO_DETAILS, type Variant } from "../variant.js";

describe("combinationKey", () => {
  it("dit chaque axe à sa place, `-` pour un axe vide", () => {
    expect(combinationKey({ sizeId: null, colourId: null, formatId: null })).toBe("-/-/-");
    expect(combinationKey({ sizeId: "s", colourId: "c", formatId: "f" })).toBe("s/c/f");
  });

  /** Une même valeur sur deux axes différents n'est pas la même combinaison. */
  it("la place compte : taille seule, couleur seule et format seul diffèrent", () => {
    const keys = [
      combinationKey({ sizeId: "x", colourId: null, formatId: null }),
      combinationKey({ sizeId: null, colourId: "x", formatId: null }),
      combinationKey({ sizeId: null, colourId: null, formatId: "x" }),
    ];

    expect(new Set(keys).size).toBe(3);
  });

  it("ne dépend que des trois identifiants : le code de taille, le SKU, le prix et l'état n'y entrent pas", () => {
    const active: Variant = {
      id: "a",
      sku: "FS-X-M-01",
      sequence: 1,
      sizeId: "s",
      colourId: "c",
      formatId: null,
      priceCents: 100,
      status: "active",
      ...NO_DETAILS,
    };

    const other: Variant = { ...active, sku: "FS-X-L-09", priceCents: null, status: "deleted" };

    expect(combinationKey(active)).toBe(combinationKey(other));
  });
});
