import { shippable } from "../../../../shipment/domain/entities/__tests__/shipment-fixtures.js";
import { ArticleIndex } from "../article-index.js";
import { ITEMS, index, row } from "./packing-list-fixtures.js";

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

describe("ArticleIndex : codes et doublons", () => {
  const twins = new ArticleIndex(
    [
      {
        sku: "MUG",
        gtin: "036000291452",
        supplierReference: null,
        sizeCode: null,
        colourNames: [],
      },
      {
        sku: "TEE-S",
        gtin: "036000291452",
        supplierReference: null,
        sizeCode: null,
        colourNames: [],
      },
    ],
    ITEMS,
  );

  it("rend les deux articles quand deux portent le même code-barres : rien ne se devine", () => {
    expect(twins.skusOf(row({ code: "036000291452" }))).toEqual(["MUG", "TEE-S"]);
  });

  it("un SKU exact l'emporte sur un code-barres qui lui ressemble", () => {
    const sku = new ArticleIndex(
      [
        {
          sku: "36000291452",
          gtin: null,
          supplierReference: null,
          sizeCode: null,
          colourNames: [],
        },
      ],
      [shippable({ sku: "36000291452" })],
    );
    expect(sku.skusOf(row({ code: "36000291452" }))).toEqual(["36000291452"]);
  });

  it.each(["03600029145", "0360002914521234", "ABC036000291452", "036000291452 9"])(
    "« %s » n'est pas un code-barres : il ne rattache rien",
    (code) => {
      expect(index().skusOf(row({ code }))).toEqual([]);
    },
  );

  it("un article sans code-barres n'est jamais trouvé par un code vide ou par rien", () => {
    expect(index().skusOf(row({ code: "TEE-S" }))).toEqual(["TEE-S"]);
    expect(index().skusOf(row({ code: "", supplierReference: "" }))).toEqual([]);
  });

  it("une référence qui ne dit pas la taille d'un article sans taille ne le rattache pas", () => {
    expect(index().skusOf(row({ code: "", supplierReference: "NB-T1", size: "XL" }))).toEqual([]);
  });

  it("bySku rend le SKU tel que commandé, jamais tel que saisi", () => {
    expect(index().bySku("  tee-m ")).toBe("TEE-M");
    expect(index().bySku("")).toBeNull();
  });
});
