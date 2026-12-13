import { AT, colourIds, facts, sizeIds, tee } from "../../entities/__tests__/product-fixtures.js";
import { CareInstructions } from "../../value-objects/care-instructions.js";
import { Composition } from "../../value-objects/composition.js";
import { hasComposition, missingColourImages } from "../presentation-readiness.js";

const IMAGE = "https://media.test/noir.webp";

/** Un t-shirt Noir / Vert / Bleu : M / Noir active, M / Vert arrêtée ; Bleu sans déclinaison. */
function shirt() {
  const product = tee(["Noir", "Vert", "Bleu"]);
  for (const [id, colour] of [
    ["v-1", "Noir"],
    ["v-2", "Vert"],
  ] as const) {
    product.addVariant(id, {
      sizeIds: sizeIds("M"),
      colourIds: colourIds(colour),
      formatIds: [],
      priceCents: 2500,
      facts: facts(),
      at: AT,
    });
  }
  product.discontinueVariant("v-2");
  return product;
}

describe("hasComposition", () => {
  it("dit si la composition est posée", () => {
    const product = shirt();

    expect(hasComposition(product)).toBe(false);
    product.presentation.setGarment({
      composition: Composition.of([{ fibre: "cotton", percent: 100 }]),
      care: CareInstructions.NONE,
      traceability: null,
    });
    expect(hasComposition(product)).toBe(true);
  });
});

describe("missingColourImages", () => {
  it("nomme les couleurs de l'axe portées par une déclinaison active et sans image", () => {
    const product = shirt();

    expect(missingColourImages(product)).toEqual(["colour-Noir"]);
    product.presentation.setColourMedia("colour-Noir", [IMAGE], "Noir");
    expect(missingColourImages(product)).toEqual([]);
  });

  it("ne compte pas la galerie générale pour une couleur", () => {
    const product = shirt();
    product.presentation.setGallery([IMAGE]);

    expect(missingColourImages(product)).toEqual(["colour-Noir"]);
  });

  it("rend les couleurs dans l'ordre de l'axe, chacune une fois même portée par plusieurs déclinaisons", () => {
    const product = tee(["Vert", "Noir"]);
    for (const [id, colour, size] of [
      ["v-1", "Noir", "S"],
      ["v-2", "Noir", "M"],
      ["v-3", "Vert", "M"],
    ] as const) {
      product.addVariant(id, {
        sizeIds: sizeIds(size),
        colourIds: colourIds(colour),
        formatIds: [],
        priceCents: 2500,
        facts: facts(),
        at: AT,
      });
    }

    expect(missingColourImages(product)).toEqual(["colour-Vert", "colour-Noir"]);
  });

  it("une déclinaison arrêtée puis réactivée remet sa couleur à illustrer", () => {
    const product = shirt();

    expect(missingColourImages(product)).not.toContain("colour-Vert");
    product.reactivateVariant("v-2");
    expect(missingColourImages(product)).toEqual(["colour-Noir", "colour-Vert"]);
  });

  it("un produit sans déclinaison n'a aucune couleur à illustrer", () => {
    expect(missingColourImages(tee(["Noir", "Vert"]))).toEqual([]);
  });
});
