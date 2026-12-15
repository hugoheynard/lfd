import { index, row } from "./packing-list-fixtures.js";

const skusOf = (overrides: Parameters<typeof row>[0]) => index().skusOf(row(overrides));

describe("ArticleIndex", () => {
  it("reconnaît un SKU sans égard à la casse", () => {
    expect(skusOf({ code: "mug" })).toEqual(["MUG"]);
  });

  it("reconnaît un code-barres, UPC-A ou EAN-13 du même article", () => {
    expect(skusOf({ code: "036000291452" })).toEqual(["MUG"]);
    expect(skusOf({ code: "0036000291452" })).toEqual(["MUG"]);
  });

  it("reconnaît la référence du modèle avec sa taille et sa couleur, dans chaque langue", () => {
    const teeM = { code: "", supplierReference: "nb-t1", size: "m" };
    expect(skusOf({ ...teeM, colour: "BLACK" })).toEqual(["TEE-M"]);
    expect(skusOf({ ...teeM, colour: "Rouge" })).toEqual([]);
  });

  it("rend toutes les tailles quand la ligne n'en dit aucune", () => {
    expect(skusOf({ code: "", supplierReference: "NB-T1" })).toEqual(["TEE-S", "TEE-M"]);
  });

  it("essaie la référence quand le code ne dit rien, et rien sans code ni référence", () => {
    expect(skusOf({ code: "???", supplierReference: "NB-T1", size: "S" })).toEqual(["TEE-S"]);
    expect(skusOf({ code: "" })).toEqual([]);
  });
});
