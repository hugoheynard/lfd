import {
  colours,
  adultChart,
  AT,
  colourIds,
  facts,
  sizeIds,
  tee,
  draft,
  TEES,
} from "./product-fixtures.js";
import {
  InvalidModelHeightError,
  ModelSizeInUseError,
  ModelSizeNotUsableError,
} from "../../errors/garment-errors.js";
import { ColourNotOnProductError } from "../../errors/media-errors.js";
import { ProductArchivedError, ProductNotFoundError } from "../../errors/product-errors.js";
import { CareInstructions } from "../../value-objects/care-instructions.js";
import { Composition } from "../../value-objects/composition.js";
import { Traceability } from "../../value-objects/traceability.js";
import { Product } from "../product.js";
import type { GarmentSheet } from "../product-presentation.js";

const IMAGE = "https://media.test/noir.webp";
const OTHER = "https://media.test/vert.webp";

const SHEET: GarmentSheet = {
  composition: Composition.of([
    { fibre: "cotton", percent: 95 },
    { fibre: "elastane", percent: 5 },
  ]),
  care: CareInstructions.of(["wash_30", "do_not_tumble_dry"]),
  traceability: Traceability.of({
    weavingCountry: "PT",
    dyeingCountry: null,
    makingCountry: "FR",
    recycledPercent: 10,
  }),
};

function reloaded(product: Product): Product {
  return Product.rehydrate(product.toPersistence());
}

/** Un t-shirt Noir / Vert, avec une déclinaison M / Noir. */
function shirt(): Product {
  const product = tee(["Noir", "Vert"]);
  product.addVariant("v-1", {
    sizeIds: sizeIds("M"),
    colourIds: colourIds("Noir"),
    formatIds: [],
    priceCents: 2500,
    facts: facts(),
    at: AT,
  });
  return product;
}

describe("Product.presentation — la fiche textile", () => {
  it("pose la fiche, la relit telle quelle ; la même renvoyée ne change rien", () => {
    const product = shirt();

    expect(product.presentation.setGarment(SHEET)).toBe(true);
    const again = reloaded(product);
    expect(again.presentation.garment.composition?.label).toBe("95 % coton, 5 % élasthanne");
    expect(again.presentation.setGarment(SHEET)).toBe(false);
  });

  it("est refusée sur un produit archivé, et n'existe plus sur un supprimé", () => {
    const product = draft();
    product.archive();

    expect(() => product.presentation.setGarment(SHEET)).toThrow(ProductArchivedError);
    expect(() => product.presentation.setGallery([])).toThrow(ProductArchivedError);
    product.delete();
    expect(() => product.presentation.setGarment(SHEET)).toThrow(ProductNotFoundError);
  });

  it("poser une fiche vide sur un produit sans fiche ne change rien", () => {
    expect(
      shirt().presentation.setGarment({
        composition: null,
        care: CareInstructions.NONE,
        traceability: null,
      }),
    ).toBe(false);
  });

  // Les trois états de la traçabilité : rien de dit, 0 % recyclé (dit), 10 %.
  it("distingue une traçabilité absente, un 0 % recyclé et un 10 % recyclé", () => {
    const product = shirt();
    const sheet = (traceability: GarmentSheet["traceability"]): GarmentSheet => ({
      composition: null,
      care: CareInstructions.NONE,
      traceability,
    });
    const trace = (recycledPercent: number | null) =>
      Traceability.of({
        weavingCountry: null,
        dyeingCountry: null,
        makingCountry: null,
        recycledPercent,
      });

    expect(product.presentation.setGarment(sheet(trace(0)))).toBe(true);
    expect(reloaded(product).presentation.garment.traceability?.recycledPercent).toBe(0);
    expect(product.presentation.setGarment(sheet(trace(0)))).toBe(false);
    expect(product.presentation.setGarment(sheet(trace(10)))).toBe(true);
    expect(product.presentation.setGarment(sheet(null))).toBe(true);
    expect(reloaded(product).presentation.garment.traceability).toBeNull();
  });

  it("une composition rangée autrement mais égale ne change rien ; effacer la composition change", () => {
    const product = shirt();
    product.presentation.setGarment(SHEET);
    const reordered: GarmentSheet = {
      ...SHEET,
      composition: Composition.of([
        { fibre: "elastane", percent: 5 },
        { fibre: "cotton", percent: 95 },
      ]),
    };

    expect(product.presentation.setGarment(reordered)).toBe(false);
    expect(product.presentation.setGarment({ ...SHEET, composition: null })).toBe(true);
    expect(reloaded(product).presentation.garment.composition).toBeNull();
  });
});

describe("Product.presentation — la coupe", () => {
  it("pose la coupe et le mannequin, jugé contre la grille du produit", () => {
    const product = shirt();

    expect(
      product.presentation.setFit("relaxed", { sizeId: "size-M", heightCm: 185 }, adultChart()),
    ).toBe(true);
    expect(reloaded(product).presentation.fitting).toMatchObject({
      fit: "relaxed",
      model: { sizeId: "size-M", heightCm: 185 },
    });
    expect(
      product.presentation.setFit("relaxed", { sizeId: "size-M", heightCm: 185 }, adultChart()),
    ).toBe(false);
  });

  it("refuse une taille retirée, et une grille qui n'est pas celle du produit", () => {
    const product = shirt();
    const otherChart = { ...adultChart(), id: "chart-baby" };

    expect(() =>
      product.presentation.setFit(null, { sizeId: "size-M", heightCm: 185 }, adultChart(["M"])),
    ).toThrow(ModelSizeNotUsableError);
    expect(() =>
      product.presentation.setFit(null, { sizeId: "size-M", heightCm: 185 }, otherChart),
    ).toThrow("n'a pas de grille");
  });

  /**
   * Régression : une taille retirée de la grille après la pose faisait refuser
   * le formulaire renvoyé tel quel, quand seule la coupe changeait.
   */
  it("garde le mannequin déjà posé quand sa taille a été retirée depuis", () => {
    const product = shirt();
    product.presentation.setFit("fitted", { sizeId: "size-M", heightCm: 185 }, adultChart());

    expect(
      product.presentation.setFit(
        "relaxed",
        { sizeId: "size-M", heightCm: 185 },
        adultChart(["M"]),
      ),
    ).toBe(true);
    expect(() =>
      product.presentation.setFit(
        "relaxed",
        { sizeId: "size-M", heightCm: 180 },
        adultChart(["M"]),
      ),
    ).toThrow(ModelSizeNotUsableError);
  });

  it("refuse de changer de grille tant que le mannequin en porte une taille", () => {
    const product = tee(["Noir"]);
    product.presentation.setFit(null, { sizeId: "size-S", heightCm: 170 }, adultChart());

    expect(() =>
      product.declareAxes({
        sizeChart: null,
        colourIds: colourIds("Noir"),
        colours: colours(),
        formats: [],
      }),
    ).toThrow(ModelSizeInUseError);
    product.presentation.setFit(null, null, null);
    expect(
      product.declareAxes({
        sizeChart: null,
        colourIds: colourIds("Noir"),
        colours: colours(),
        formats: [],
      }),
    ).toBe(true);
  });
});

describe("Product.presentation — un refus de la coupe", () => {
  it("n'écrit rien", () => {
    const product = shirt();
    product.presentation.setFit("fitted", { sizeId: "size-M", heightCm: 185 }, adultChart());

    expect(() =>
      product.presentation.setFit("relaxed", { sizeId: "size-M", heightCm: 99 }, adultChart()),
    ).toThrow(InvalidModelHeightError);
    expect(product.presentation.fitting).toMatchObject({
      fit: "fitted",
      model: { sizeId: "size-M", heightCm: 185 },
    });
  });
});

describe("Product.presentation — la coupe : les trois états", () => {
  it("distingue la coupe seule, le mannequin seul et l'effacement", () => {
    const product = shirt();
    const model = { sizeId: "size-M", heightCm: 185 };

    expect(product.presentation.setFit(null, null, adultChart())).toBe(false);
    expect(product.presentation.setFit("fitted", null, adultChart())).toBe(true);
    expect(product.presentation.setFit("fitted", null, adultChart())).toBe(false);
    expect(product.presentation.setFit("fitted", model, adultChart())).toBe(true);
    // Même taille, autre hauteur : un changement.
    expect(product.presentation.setFit("fitted", { ...model, heightCm: 186 }, adultChart())).toBe(
      true,
    );
    // Autre taille, même hauteur : un changement.
    expect(
      product.presentation.setFit("fitted", { sizeId: "size-L", heightCm: 186 }, adultChart()),
    ).toBe(true);
    expect(product.presentation.setFit(null, null, null)).toBe(true);
    expect(reloaded(product).presentation.fitting).toEqual({ fit: null, model: null });
  });

  it("changer de grille est permis une fois le mannequin retiré, et refusé tant qu'il reste", () => {
    const product = tee(["Noir"]);
    product.presentation.setFit("regular", null, adultChart());

    expect(() => product.presentation.assertChartChange("chart-autre")).not.toThrow();
    product.presentation.setFit("regular", { sizeId: "size-S", heightCm: 170 }, adultChart());
    expect(() => product.presentation.assertChartChange("chart-autre")).toThrow(
      ModelSizeInUseError,
    );
    // Rester sur la même grille n'est pas la changer.
    expect(() => product.presentation.assertChartChange("chart-adult")).not.toThrow();
  });
});

describe("Product.presentation — les galeries", () => {
  it("pose la galerie d'une couleur de l'axe ; refuse une couleur que le produit ne déclare pas", () => {
    const product = shirt();

    expect(product.presentation.setColourMedia("colour-Noir", [IMAGE], "Noir")).toBe(true);
    expect(reloaded(product).presentation.galleries.colour("colour-Noir")).toEqual([IMAGE]);
    expect(() => product.presentation.setColourMedia("colour-Rouge", [IMAGE], "Rouge")).toThrow(
      ColourNotOnProductError,
    );
  });

  it("garde la galerie d'une couleur retirée de l'axe, et la rend si la couleur revient", () => {
    const product = shirt();
    product.presentation.setColourMedia("colour-Vert", [OTHER], "Vert");
    const axes = (names: readonly string[]) => ({
      sizeChart: adultChart(),
      colourIds: colourIds(...names),
      colours: colours(),
      formats: [],
    });

    product.declareAxes(axes(["Noir"]));
    expect(reloaded(product).presentation.galleries.colour("colour-Vert")).toEqual([OTHER]);
    expect(product.presentation.galleries.shows(OTHER)).toBe(true);
    product.declareAxes(axes(["Noir", "Vert"]));
    expect(product.presentation.galleries.colour("colour-Vert")).toEqual([OTHER]);
  });

  it("repointe une image sur un produit archivé : il se restaure avec ses images", () => {
    const product = shirt();
    product.presentation.setGallery([IMAGE]);
    product.archive();

    expect(product.presentation.repoint(IMAGE, OTHER)).toBe(true);
    expect(product.presentation.galleries.general).toEqual([OTHER]);
    product.restore(TEES);
    expect(product.presentation.repoint(IMAGE, OTHER)).toBe(false);
  });

  it("une galerie vide sur une couleur de l'axe sans galerie ne change rien ; la même galerie non plus", () => {
    const product = shirt();

    expect(product.presentation.setColourMedia("colour-Noir", [], "Noir")).toBe(false);
    expect(product.presentation.setColourMedia("colour-Noir", [IMAGE], "Noir")).toBe(true);
    expect(product.presentation.setColourMedia("colour-Noir", [IMAGE], "Noir")).toBe(false);
    expect(product.presentation.setColourMedia("colour-Noir", [], "Noir")).toBe(true);
    expect(product.presentation.galleries.entries).toEqual([]);
  });

  it("refuse la couleur hors axe avant d'examiner les images", () => {
    const product = shirt();

    expect(() =>
      product.presentation.setColourMedia("colour-Rouge", [IMAGE, IMAGE], "Rouge"),
    ).toThrow(ColourNotOnProductError);
  });

  it("repointer une image absente ne change rien", () => {
    const product = shirt();
    product.presentation.setGallery([IMAGE]);

    expect(product.presentation.repoint(OTHER, IMAGE)).toBe(false);
  });
});
