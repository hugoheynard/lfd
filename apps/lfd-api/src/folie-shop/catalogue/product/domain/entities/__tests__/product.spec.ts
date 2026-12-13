import { InvalidLocalizedTextError } from "../../../../../../platform/i18n/localized-text.js";
import {
  ProductArchivedError,
  ProductCategoryNotActiveError,
  ProductNotArchivedError,
  ProductNotFoundError,
} from "../../errors/product-errors.js";
import {
  AxisSourceNotActiveError,
  AxisSourceNotFoundError,
  AxisValueInUseError,
  AxisValueNotUsableError,
  DuplicateAxisValueError,
} from "../../errors/variant-errors.js";
import { Product } from "../product.js";
import {
  adultChart,
  AT,
  colourIds,
  colours,
  draft,
  facts,
  format,
  idsFrom,
  sizeIds,
  TEES,
  tee,
} from "./product-fixtures.js";

const ARCHIVED_CATEGORY = { ...TEES, status: "archived" } as const;
const OTHER = { id: "cat-mugs", name: "Mugs", status: "active" } as const;

describe("Product.draft", () => {
  it("naît en brouillon, sans axe, avec une déclinaison par défaut sans prix", () => {
    const product = draft();

    expect(product.status).toBe("draft");
    expect(product.axes.sizeChartId).toBeNull();
    expect(product.variants).toEqual([
      {
        id: "v-default",
        sku: "FS-ABCDEF-01",
        sequence: 1,
        sizeId: null,
        colourId: null,
        formatId: null,
        priceCents: null,
        status: "active",
        parcel: null,
        gtin: null,
        supplierReference: null,
      },
    ]);
    expect(product.defaultVariantId).toBe("v-default");
    expect(product.toPersistence().priceChanges).toEqual([]);
  });

  it("né avec ses axes, il n'a pas de déclinaison ; des axes vides valent « sans axe »", () => {
    const withAxes = tee(["Noir"]);
    const empty = Product.draft({
      id: "p",
      code: "FS-X",
      name: { fr: "Tote bag" },
      category: TEES,
      axes: { sizeChart: null, colourIds: [], colours: [], formats: [] },
      defaultVariantId: "v",
      at: AT,
    });

    expect(withAxes.variants).toEqual([]);
    expect(withAxes.axes.sizeChartId).toBe("chart-adult");
    expect(empty.variants.map((v) => v.id)).toEqual(["v"]);
    expect(empty.defaultVariantId).toBe("v");
  });

  it("refuse de naître avec une grille archivée", () => {
    expect(() =>
      Product.draft({
        id: "p",
        code: "FS-X",
        name: { fr: "Tee" },
        category: TEES,
        axes: { sizeChart: adultChart([], "archived"), colourIds: [], colours: [], formats: [] },
        defaultVariantId: "v",
        at: AT,
      }),
    ).toThrow(AxisSourceNotActiveError);
  });

  it("refuse un nom sans français", () => {
    expect(() =>
      Product.draft({
        id: "p",
        code: "FS-X",
        name: { fr: "  ", en: "Tee" },
        category: TEES,
        axes: null,
        defaultVariantId: "v",
        at: AT,
      }),
    ).toThrow(InvalidLocalizedTextError);
  });

  it.each(["archived", "deleted"] as const)("refuse une catégorie %s", (status) => {
    expect(() =>
      Product.draft({
        id: "p",
        code: "FS-X",
        name: { fr: "Tee" },
        category: { ...TEES, status },
        axes: null,
        defaultVariantId: "v",
        at: AT,
      }),
    ).toThrow(ProductCategoryNotActiveError);
  });

  it("se relit à l'identique", () => {
    const product = tee(["Noir"]);
    product.generateVariants(
      {
        sizeIds: sizeIds("S"),
        colourIds: colourIds("Noir"),
        formatIds: [],
        priceCents: 2500,
        facts: facts(),
        at: AT,
      },
      idsFrom(),
    );

    const again = Product.rehydrate({ ...product.toPersistence(), priceChanges: [] });

    expect(again.toPersistence()).toEqual({ ...product.toPersistence(), priceChanges: [] });
  });
});

describe("Product — nom et catégorie", () => {
  it("renomme, et rend false pour le même nom", () => {
    const product = draft();

    expect(product.rename({ fr: "T-shirt Folie bio" })).toBe(true);
    expect(product.rename({ fr: "T-shirt Folie bio" })).toBe(false);
    expect(product.variants[0]?.sku).toBe("FS-ABCDEF-01");
  });

  it("change de catégorie, rend false pour la même, refuse une archivée", () => {
    const product = draft();

    expect(product.placement.moveTo(TEES)).toBe(false);
    expect(product.placement.moveTo(OTHER)).toBe(true);
    expect(product.categoryId).toBe("cat-mugs");
    expect(() => product.placement.moveTo({ ...ARCHIVED_CATEGORY, id: "cat-old" })).toThrow(
      ProductCategoryNotActiveError,
    );
  });
});

describe("Product.declareAxes", () => {
  const none = { sizeChart: null, colourIds: [], colours: [], formats: [] };

  it("déclare grille, couleurs et formats, et rend false pour les mêmes", () => {
    const product = draft();
    const declaration = {
      sizeChart: adultChart(),
      colourIds: colourIds("Noir", "Blanc"),
      colours: colours(),
      formats: [format("f-30", "30 cl")],
    };

    expect(product.declareAxes(declaration)).toBe(true);
    expect(product.axes.colourIds).toEqual(["colour-Noir", "colour-Blanc"]);
    expect(product.axes.declaredFormats.map((f) => f.label.fr)).toEqual(["30 cl"]);
    expect(product.declareAxes({ ...declaration, formats: [format("f-30", "30 cl", false)] })).toBe(
      false,
    );
  });

  it("refuse une grille archivée, une grille supprimée, une couleur ajoutée archivée", () => {
    const product = draft();

    expect(() => product.declareAxes({ ...none, sizeChart: adultChart([], "archived") })).toThrow(
      AxisSourceNotActiveError,
    );
    expect(() => product.declareAxes({ ...none, sizeChart: adultChart([], "deleted") })).toThrow(
      AxisSourceNotFoundError,
    );
    expect(() =>
      product.declareAxes({ ...none, colourIds: colourIds("Vert"), colours: colours(["Vert"]) }),
    ).toThrow(AxisSourceNotActiveError);
    expect(() => product.declareAxes({ ...none, colourIds: ["colour-inconnue"] })).toThrow(
      AxisSourceNotFoundError,
    );
  });

  it("garde une couleur déjà déclarée même archivée depuis", () => {
    const product = tee(["Noir"]);

    expect(
      product.declareAxes({
        sizeChart: adultChart(),
        colourIds: colourIds("Noir", "Blanc"),
        colours: colours(["Noir"]),
        formats: [],
      }),
    ).toBe(true);
  });

  it("refuse une couleur ou un format en double, et un format inconnu repris par id", () => {
    const product = draft();

    expect(() =>
      product.declareAxes({ ...none, colourIds: colourIds("Noir", "Noir"), colours: colours() }),
    ).toThrow(DuplicateAxisValueError);
    expect(() =>
      product.declareAxes({ ...none, formats: [format("a", "30 cl"), format("b", "30 CL")] }),
    ).toThrow(DuplicateAxisValueError);
    expect(() => product.declareAxes({ ...none, formats: [format("x", "A3", false)] })).toThrow(
      AxisValueNotUsableError,
    );
  });

  it("refuse de retirer une couleur, un format ou la grille qu'une déclinaison porte", () => {
    const product = tee(["Noir", "Blanc"], [format("f-30", "30 cl")]);
    product.addVariant("v-1", {
      sizeIds: sizeIds("M"),
      colourIds: colourIds("Noir"),
      formatIds: ["f-30"],
      priceCents: null,
      facts: facts(),
      at: AT,
    });
    const full = {
      sizeChart: adultChart(),
      colourIds: colourIds("Noir", "Blanc"),
      colours: colours(),
      formats: [format("f-30", "30 cl", false)],
    };

    expect(() => product.declareAxes({ ...full, colourIds: colourIds("Blanc") })).toThrow(
      AxisValueInUseError,
    );
    expect(() => product.declareAxes({ ...full, formats: [] })).toThrow(AxisValueInUseError);
    expect(() => product.declareAxes({ ...full, sizeChart: null })).toThrow(AxisValueInUseError);
    expect(product.declareAxes({ ...full, colourIds: colourIds("Noir") })).toBe(true);
  });

  it("retire un format libre et le garde en base ; le reprendre par id le remet", () => {
    const product = draft();
    product.declareAxes({ ...none, formats: [format("f-30", "30 cl"), format("f-45", "45 cl")] });

    product.declareAxes({ ...none, formats: [format("f-30", "30 cl", false)] });
    expect(product.axes.formats.map((f) => [f.id, f.withdrawn])).toEqual([
      ["f-30", false],
      ["f-45", true],
    ]);
    product.declareAxes({
      ...none,
      formats: [format("f-45", "45 cl", false), format("f-30", "30 cl", false)],
    });
    expect(product.axes.declaredFormats.map((f) => f.id)).toEqual(["f-45", "f-30"]);
  });

  it("une déclinaison supprimée ne retient plus sa couleur", () => {
    const product = tee(["Noir", "Blanc"]);
    const variantOf = (id: string, colour: string) =>
      product.addVariant(id, {
        sizeIds: sizeIds("M"),
        colourIds: colourIds(colour),
        formatIds: [],
        priceCents: null,
        facts: facts(),
        at: AT,
      });
    variantOf("v-noir", "Noir");
    variantOf("v-blanc", "Blanc");
    product.setDefaultVariant("v-blanc");
    const onlyWhite = {
      sizeChart: adultChart(),
      colourIds: colourIds("Blanc"),
      colours: colours(),
      formats: [],
    };

    product.discontinueVariant("v-noir");
    expect(() => product.declareAxes(onlyWhite)).toThrow(AxisValueInUseError);
    product.deleteVariant("v-noir");
    expect(product.declareAxes(onlyWhite)).toBe(true);
  });
});

describe("Product — archiver, restaurer, supprimer", () => {
  it("archive, puis refuse toute modification sauf la restauration", () => {
    const product = draft();

    expect(product.archive()).toBe(true);
    expect(product.archive()).toBe(false);
    expect(() => product.rename({ fr: "Autre" })).toThrow(ProductArchivedError);
    expect(() => product.changePrice("v-default", 100, AT)).toThrow(ProductArchivedError);
    expect(() => product.placement.moveTo(OTHER)).toThrow(ProductArchivedError);
    expect(product.restore(TEES)).toBe(true);
    expect(product.status).toBe("draft");
  });

  it("restaure en brouillon, refuse si sa catégorie est archivée, rend false hors archive", () => {
    const product = draft();

    expect(product.restore(TEES)).toBe(false);
    product.archive();
    expect(() => product.restore(ARCHIVED_CATEGORY)).toThrow(ProductCategoryNotActiveError);
    expect(product.status).toBe("archived");
  });

  it("ne supprime que depuis l'archive ; supprimé, il n'existe plus pour aucun geste", () => {
    const product = draft();

    expect(() => product.delete()).toThrow(ProductNotArchivedError);
    product.archive();
    product.delete();
    expect(product.status).toBe("deleted");
    expect(() => product.rename({ fr: "X" })).toThrow(ProductNotFoundError);
    expect(() => product.restore(TEES)).toThrow(ProductNotFoundError);
    expect(() => product.archive()).toThrow(ProductNotFoundError);
    expect(() => product.delete()).toThrow(ProductNotFoundError);
  });
});
