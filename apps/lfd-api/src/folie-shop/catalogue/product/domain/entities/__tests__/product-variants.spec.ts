import { ProductArchivedError, ProductNotFoundError } from "../../errors/product-errors.js";
import {
  AxisLeftEmptyError,
  AxisNotDeclaredError,
  AxisValueInUseError,
  AxisValueNotUsableError,
  CombinationTakenError,
  DefaultVariantDiscontinueError,
  InvalidPriceError,
  SingleCombinationExpectedError,
  VariantDiscontinuedError,
  VariantNotDiscontinuedError,
  VariantNotFoundError,
  VariantOfAnotherProductError,
} from "../../errors/variant-errors.js";
import { Product } from "../product.js";
import type { VariantsRequest } from "../product-inputs.js";
import { STORED_INTEGER_MAX } from "../../../../shared/domain/stored-integer.js";
import {
  ADULT_SIZES,
  adultChart,
  AT,
  COLOUR_NAMES,
  colourIds,
  colours,
  draft,
  facts,
  format,
  idsFrom,
  sizeIds,
  tee,
} from "./product-fixtures.js";

const LATER = new Date(AT.getTime() + 60_000);

function request(overrides: Partial<VariantsRequest> = {}): VariantsRequest {
  return {
    sizeIds: sizeIds(...ADULT_SIZES),
    colourIds: colourIds(...COLOUR_NAMES),
    formatIds: [],
    priceCents: 2500,
    facts: facts(),
    at: AT,
    ...overrides,
  };
}

/**
 * Un t-shirt né avec ses axes, puis deux déclinaisons : `v-1` (M / Noir,
 * 25 €), devenue la défaut d'elle-même, et `v-2` (S / Blanc, sans prix).
 */
function oneTee() {
  const product = tee(["Noir", "Blanc"]);
  product.addVariant("v-1", request({ sizeIds: sizeIds("M"), colourIds: colourIds("Noir") }));
  product.addVariant(
    "v-2",
    request({ sizeIds: sizeIds("S"), colourIds: colourIds("Blanc"), priceCents: null }),
  );
  return product;
}

describe("Product — la déclinaison par défaut d'un produit né avec ses axes", () => {
  it("naît sans déclinaison ; la première créée devient la défaut, la suivante non", () => {
    const product = tee(["Noir"]);
    expect(product.variants).toEqual([]);
    expect(product.defaultVariantId).toBeNull();

    const [first, second] = product.generateVariants(
      request({ sizeIds: sizeIds("S", "M"), colourIds: colourIds("Noir") }),
      idsFrom(),
    );

    expect(product.defaultVariantId).toBe(first?.id);
    expect(second?.id).not.toBe(product.defaultVariantId);
  });

  it("le chemin du mug : sans axe, puis des couleurs ; la déclinaison nue s'arrête une fois remplacée", () => {
    const mug = draft();
    mug.declareAxes({
      sizeChart: null,
      colourIds: colourIds("Noir", "Blanc"),
      colours: colours(),
      formats: [],
    });
    const created = mug.generateVariants(
      request({ sizeIds: [], colourIds: colourIds("Noir", "Blanc") }),
      idsFrom(),
    );

    expect(mug.defaultVariantId).toBe("v-default");
    expect(() => mug.discontinueVariant("v-default")).toThrow(DefaultVariantDiscontinueError);
    mug.setDefaultVariant(created[0]?.id ?? "");
    mug.discontinueVariant("v-default");
    mug.deleteVariant("v-default");
    expect(mug.variants.filter((v) => v.status !== "deleted")).toHaveLength(2);
  });
});

describe("Product.generateVariants — la grille en un geste", () => {
  it("un axe : une déclinaison par couleur", () => {
    const mug = draft();
    mug.declareAxes({
      sizeChart: null,
      colourIds: colourIds("Noir", "Blanc"),
      colours: colours(),
      formats: [],
    });

    const created = mug.generateVariants(
      request({ sizeIds: [], colourIds: colourIds("Noir", "Blanc") }),
      idsFrom(),
    );

    expect(created.map((v) => [v.sizeId, v.colourId, v.formatId])).toEqual([
      [null, "colour-Noir", null],
      [null, "colour-Blanc", null],
    ]);
  });

  it("deux axes : 5 tailles × 6 couleurs = 30, dans l'ordre taille puis couleur, au prix commun", () => {
    const product = tee();

    const created = product.generateVariants(request(), idsFrom());

    expect(created).toHaveLength(30);
    expect(created[0]).toMatchObject({
      sizeId: "size-XS",
      colourId: "colour-Noir",
      priceCents: 2500,
    });
    expect(created[29]).toMatchObject({ sizeId: "size-XL", colourId: "colour-Ecru" });
    expect(new Set(created.map((v) => v.sku)).size).toBe(30);
  });

  it("trois axes : taille × couleur × format", () => {
    const product = tee(["Noir", "Blanc"], [format("f-a3", "A3"), format("f-a2", "A2")]);

    const created = product.generateVariants(
      request({
        sizeIds: sizeIds("S", "M"),
        colourIds: colourIds("Noir", "Blanc"),
        formatIds: ["f-a3", "f-a2"],
      }),
      idsFrom(),
    );

    expect(created).toHaveLength(8);
    expect(created[1]).toMatchObject({
      sizeId: "size-S",
      colourId: "colour-Noir",
      formatId: "f-a2",
    });
  });

  it("rejouée, ne crée rien ; une couleur de plus ne crée que ses combinaisons", () => {
    const product = tee();
    const ids = idsFrom();
    product.generateVariants(request({ colourIds: colourIds("Noir", "Blanc") }), ids);

    expect(
      product.generateVariants(request({ colourIds: colourIds("Noir", "Blanc") }), ids),
    ).toEqual([]);
    const added = product.generateVariants(
      request({ colourIds: colourIds("Noir", "Blanc", "Vert") }),
      ids,
    );
    expect(added).toHaveLength(5);
    expect(added.every((v) => v.colourId === "colour-Vert")).toBe(true);
  });

  it("une combinaison tenue par une arrêtée n'est pas recréée ; libérée par une suppression, elle l'est", () => {
    const product = oneTee();
    product.discontinueVariant("v-2");
    const m = { sizeIds: sizeIds("M"), colourIds: colourIds("Noir") };
    product.addVariant("v-3", request({ sizeIds: sizeIds("S"), colourIds: colourIds("Noir") }));
    product.setDefaultVariant("v-3");
    product.discontinueVariant("v-1");

    expect(product.generateVariants(request(m), idsFrom("g"))).toEqual([]);
    product.deleteVariant("v-1");
    expect(product.generateVariants(request(m), idsFrom("g"))).toHaveLength(1);
  });

  it("une valeur citée deux fois ne compte qu'une fois", () => {
    const product = tee(["Noir"]);

    expect(
      product.generateVariants(
        request({ sizeIds: sizeIds("M", "M"), colourIds: colourIds("Noir") }),
        idsFrom(),
      ),
    ).toHaveLength(1);
  });
});

describe("Product — les refus d'une valeur d'axe (§ 5.4)", () => {
  const cases: readonly [string, Partial<VariantsRequest>, new (...args: never[]) => Error][] = [
    ["une taille hors de la grille", { sizeIds: ["size-XXXL"] }, AxisValueNotUsableError],
    [
      "une taille retirée",
      { facts: facts({ sizeChart: adultChart(["M"]) }), sizeIds: sizeIds("M") },
      AxisValueNotUsableError,
    ],
    [
      "une grille archivée",
      { facts: facts({ sizeChart: adultChart([], "archived") }) },
      AxisValueNotUsableError,
    ],
    [
      "une couleur archivée",
      { facts: facts({ colours: colours(["Noir"]) }) },
      AxisValueNotUsableError,
    ],
    ["une couleur non déclarée", { colourIds: ["colour-Rose"] }, AxisValueNotUsableError],
    ["un format pour un axe non déclaré", { formatIds: ["f-1"] }, AxisNotDeclaredError],
    ["l'axe taille laissé vide", { sizeIds: [] }, AxisLeftEmptyError],
    ["l'axe couleur laissé vide", { colourIds: [] }, AxisLeftEmptyError],
    ["un prix négatif", { priceCents: -1 }, InvalidPriceError],
    ["un prix au-delà d'une colonne", { priceCents: STORED_INTEGER_MAX + 1 }, InvalidPriceError],
    ["un prix non entier", { priceCents: 12.5 }, InvalidPriceError],
  ];

  it.each(cases)("generateVariants refuse %s, sans rien créer", (_, overrides, error) => {
    const product = tee(["Noir", "Blanc"]);

    expect(() =>
      product.generateVariants(request({ colourIds: colourIds("Noir"), ...overrides }), idsFrom()),
    ).toThrow(error);
    expect(product.variants).toEqual([]);
  });

  it("refuse une taille sur un produit sans grille", () => {
    expect(() => draft().addVariant("v", request({ colourIds: [] }))).toThrow(AxisNotDeclaredError);
  });

  it("addVariant refuse une combinaison présente, et plusieurs valeurs pour un axe", () => {
    const product = oneTee();

    expect(() =>
      product.addVariant("v-x", request({ sizeIds: sizeIds("M"), colourIds: colourIds("Noir") })),
    ).toThrow(CombinationTakenError);
    expect(() =>
      product.addVariant(
        "v-x",
        request({ sizeIds: sizeIds("S", "M"), colourIds: colourIds("Noir") }),
      ),
    ).toThrow(SingleCombinationExpectedError);
  });

  it("une déclinaison sans prix est permise au brouillon", () => {
    const product = tee(["Noir"]);

    const variant = product.addVariant(
      "v-1",
      request({ sizeIds: sizeIds("S"), colourIds: colourIds("Noir"), priceCents: null }),
    );

    expect(variant.priceCents).toBeNull();
    expect(product.toPersistence().priceChanges).toEqual([]);
  });

  it("un produit archivé refuse de générer", () => {
    const product = tee(["Noir"]);
    product.archive();

    expect(() => product.generateVariants(request(), idsFrom())).toThrow(ProductArchivedError);
  });
});

describe("Product — SKU", () => {
  it("racine, code de taille et rang : unique, et inchangé par un renommage", () => {
    const product = tee(["Noir"]);
    const created = product.generateVariants(
      request({ sizeIds: sizeIds("S", "M"), colourIds: colourIds("Noir") }),
      idsFrom(),
    );
    product.rename({ fr: "Autre nom" });

    expect(created.map((v) => v.sku)).toEqual(["FS-ABCDEF-S-01", "FS-ABCDEF-M-02"]);
    expect(product.variants.map((v) => v.sku)).toEqual(["FS-ABCDEF-S-01", "FS-ABCDEF-M-02"]);
  });

  it("une déclinaison supprimée garde son SKU, la suivante prend un rang neuf", () => {
    const product = oneTee();
    product.discontinueVariant("v-2");
    product.deleteVariant("v-2");

    const next = product.addVariant(
      "v-3",
      request({ sizeIds: sizeIds("M"), colourIds: colourIds("Blanc") }),
    );

    expect(next.sku).toBe("FS-ABCDEF-M-03");
    expect(product.variants.find((v) => v.id === "v-2")?.sku).toBe("FS-ABCDEF-S-02");
  });
});

describe("Product — défaut, arrêt, réactivation, suppression", () => {
  it("refuse d'arrêter la déclinaison par défaut tant qu'une autre n'a pas pris sa place", () => {
    const product = oneTee();

    expect(() => product.discontinueVariant("v-1")).toThrow(DefaultVariantDiscontinueError);
    product.setDefaultVariant("v-2");
    expect(product.discontinueVariant("v-1")?.status).toBe("discontinued");
    expect(product.discontinueVariant("v-1")).toBeNull();
  });

  it("refuse une arrêtée comme défaut, et toute modification de prix sur elle", () => {
    const product = oneTee();
    product.discontinueVariant("v-2");

    expect(() => product.setDefaultVariant("v-2")).toThrow(VariantDiscontinuedError);
    expect(() => product.changePrice("v-2", 100, AT)).toThrow(VariantDiscontinuedError);
    expect(product.setDefaultVariant("v-1")).toBe(false);
  });

  it("réactive une arrêtée, rend null pour une active", () => {
    const product = oneTee();
    product.discontinueVariant("v-2");

    expect(product.reactivateVariant("v-2")?.status).toBe("active");
    expect(product.reactivateVariant("v-2")).toBeNull();
  });

  it("ne supprime que depuis l'arrêt ; supprimée, elle est introuvable", () => {
    const product = oneTee();

    expect(() => product.deleteVariant("v-2")).toThrow(VariantNotDiscontinuedError);
    product.discontinueVariant("v-2");
    expect(product.deleteVariant("v-2").status).toBe("deleted");
    expect(() => product.deleteVariant("v-2")).toThrow(VariantNotFoundError);
    expect(() => product.reactivateVariant("v-2")).toThrow(VariantNotFoundError);
    expect(() => product.setDefaultVariant("inconnue")).toThrow(VariantNotFoundError);
  });
});

describe("Product — prix et historique", () => {
  it("le premier prix posé et chaque changement s'inscrivent, le même prix non", () => {
    const product = draft();

    expect(product.changePrice("v-default", 2500, AT)).toMatchObject({ fromCents: null });
    expect(product.changePrice("v-default", 2500, LATER)).toBeNull();
    expect(product.changePrice("v-default", 2900, LATER)?.variant.priceCents).toBe(2900);
    expect(product.toPersistence().priceChanges).toEqual([
      { variantId: "v-default", at: AT, fromCents: null, toCents: 2500 },
      { variantId: "v-default", at: LATER, fromCents: 2500, toCents: 2900 },
    ]);
  });

  it("une déclinaison créée avec un prix inscrit ce premier prix", () => {
    const product = tee(["Noir"]);
    product.addVariant("v-1", request({ sizeIds: sizeIds("S"), colourIds: colourIds("Noir") }));

    expect(product.toPersistence().priceChanges).toEqual([
      { variantId: "v-1", at: AT, fromCents: null, toCents: 2500 },
    ]);
  });

  it("refuse un prix négatif", () => {
    expect(() => draft().changePrice("v-default", -5, AT)).toThrow(InvalidPriceError);
  });

  it("change en lot : un changement par déclinaison dont le prix bouge", () => {
    const product = oneTee();
    product.changePrice("v-2", 2900, AT);

    const changes = product.changePrices(["v-2", "v-1", "v-1"], 2900, LATER);

    expect(changes.map((c) => [c.variant.id, c.fromCents])).toEqual([["v-1", 2500]]);
  });

  it("refuse le lot entier pour une déclinaison d'un autre produit, sans rien changer", () => {
    const product = oneTee();

    expect(() => product.changePrices(["v-1", "v-ailleurs"], 3000, LATER)).toThrow(
      VariantOfAnotherProductError,
    );
    expect(product.variant("v-1").priceCents).toBe(2500);
  });

  it("refuse le lot entier pour une déclinaison arrêtée ou un prix négatif", () => {
    const product = oneTee();
    product.discontinueVariant("v-2");

    expect(() => product.changePrices(["v-1", "v-2"], 3000, LATER)).toThrow(
      VariantDiscontinuedError,
    );
    expect(() => product.changePrices(["v-1"], -1, LATER)).toThrow(InvalidPriceError);
    expect(product.variant("v-1").priceCents).toBe(2500);
  });
});

describe("Product.generateVariants — tout ou rien", () => {
  /**
   * Une taille retirée ou une couleur archivée AU MILIEU de la liste ne doit
   * laisser derrière elle ni les déclinaisons d'avant, ni un défaut, ni un
   * prix dans l'historique : le refus tombe avant la première création.
   */
  it.each([
    [
      "une taille retirée au milieu",
      { facts: facts({ sizeChart: adultChart(["M"]) }), sizeIds: sizeIds("S", "M", "L") },
    ],
    [
      "une couleur archivée au milieu",
      {
        facts: facts({ colours: colours(["Blanc"]) }),
        colourIds: colourIds("Noir", "Blanc", "Vert"),
      },
    ],
  ])("%s : rien n'est créé, ni défaut, ni historique", (_, overrides) => {
    const product = tee(["Noir", "Blanc", "Vert"]);

    expect(() => product.generateVariants(request(overrides), idsFrom())).toThrow(
      AxisValueNotUsableError,
    );

    expect(product.variants).toEqual([]);
    expect(product.defaultVariantId).toBeNull();
    expect(product.toPersistence().priceChanges).toEqual([]);
  });

  it("refusée sur un produit déjà garni, l'état d'avant est intact", () => {
    const product = oneTee();
    const before = structuredClone(product.toPersistence());

    expect(() =>
      product.generateVariants(
        request({
          facts: facts({ colours: colours(["Blanc"]) }),
          colourIds: colourIds("Noir", "Blanc"),
        }),
        idsFrom("g"),
      ),
    ).toThrow(AxisValueNotUsableError);

    expect(product.toPersistence()).toEqual(before);
  });

  it("un produit sans axe, rejoué à vide, retrouve sa déclinaison nue et ne crée rien", () => {
    const product = draft();

    expect(product.generateVariants(request({ sizeIds: [], colourIds: [] }), idsFrom())).toEqual(
      [],
    );
    expect(product.variants).toHaveLength(1);
  });

  it("une valeur citée deux fois n'inscrit qu'un seul premier prix", () => {
    const product = tee(["Noir"]);

    product.generateVariants(
      request({ sizeIds: sizeIds("M", "M"), colourIds: colourIds("Noir", "Noir") }),
      idsFrom(),
    );

    expect(product.toPersistence().priceChanges).toHaveLength(1);
  });
});

describe("Product — un axe ajouté après coup", () => {
  it("la déclinaison nue garde sa combinaison ; la nouvelle ne la heurte pas", () => {
    const mug = draft();
    mug.declareAxes({
      sizeChart: null,
      colourIds: [],
      colours: colours(),
      formats: [format("f-30", "30 cl")],
    });

    const created = mug.generateVariants(
      request({ sizeIds: [], colourIds: [], formatIds: ["f-30"] }),
      idsFrom(),
    );

    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ sizeId: null, colourId: null, formatId: "f-30" });
    expect(mug.variant("v-default")).toMatchObject({ formatId: null, status: "active" });
    expect(mug.defaultVariantId).toBe("v-default");
    expect(
      mug.generateVariants(request({ sizeIds: [], colourIds: [], formatIds: ["f-30"] }), idsFrom()),
    ).toEqual([]);
  });
});

describe("Product — retirer un axe porté (§ 5.4)", () => {
  /**
   * Une déclinaison ARRÊTÉE garde sa combinaison : elle retient donc encore la
   * grille et le format. Seule la suppression les libère.
   */
  it("la grille et le format ne se retirent que quand la déclinaison qui les porte est supprimée", () => {
    const product = draft();
    const axes = {
      sizeChart: adultChart(),
      colourIds: [],
      colours: colours(),
      formats: [format("f-30", "30 cl")],
    };
    product.declareAxes(axes);
    product.addVariant(
      "v-1",
      request({ sizeIds: sizeIds("M"), colourIds: [], formatIds: ["f-30"] }),
    );
    const none = { sizeChart: null, colourIds: [], colours: colours(), formats: [] };

    product.discontinueVariant("v-1");
    expect(() => product.declareAxes(none)).toThrow(AxisValueInUseError);
    expect(() => product.declareAxes({ ...axes, formats: [] })).toThrow(AxisValueInUseError);
    expect(product.axes.sizeChartId).toBe("chart-adult");

    product.deleteVariant("v-1");
    expect(product.declareAxes(none)).toBe(true);
    expect(product.axes.sizeChartId).toBeNull();
  });
});

describe("Product — la déclinaison par défaut, de bout en bout", () => {
  it("réactiver une arrêtée ne lui rend pas le défaut ; une nouvelle ne le prend pas", () => {
    const product = oneTee();
    expect(product.setDefaultVariant("v-2")).toBe(true);
    product.discontinueVariant("v-1");

    product.reactivateVariant("v-1");
    product.addVariant("v-3", request({ sizeIds: sizeIds("L"), colourIds: colourIds("Noir") }));

    expect(product.defaultVariantId).toBe("v-2");
    expect(() => product.discontinueVariant("v-2")).toThrow(DefaultVariantDiscontinueError);
    expect(product.setDefaultVariant("v-1")).toBe(true);
    expect(product.discontinueVariant("v-2")?.status).toBe("discontinued");
  });

  it("la défaut ne se supprime pas : active, elle n'est pas arrêtée, et arrêtée elle est refusée", () => {
    const product = oneTee();

    expect(() => product.deleteVariant("v-1")).toThrow(VariantNotDiscontinuedError);
    expect(() => product.discontinueVariant("v-1")).toThrow(DefaultVariantDiscontinueError);
    expect(product.reactivateVariant("v-1")).toBeNull();
    expect(product.defaultVariantId).toBe("v-1");
  });
});

describe("Product — le prix, ses bornes et son historique", () => {
  /** Zéro est un prix (offert) : il n'est pas l'absence de prix. */
  it("0 centime se pose comme un premier prix, puis se quitte comme un prix", () => {
    const product = draft();

    expect(product.changePrice("v-default", 0, AT)).toMatchObject({ fromCents: null });
    expect(product.changePrice("v-default", 0, LATER)).toBeNull();
    expect(product.changePrice("v-default", 2500, LATER)).toMatchObject({ fromCents: 0 });
    expect(product.toPersistence().priceChanges.map((c) => [c.fromCents, c.toCents])).toEqual([
      [null, 0],
      [0, 2500],
    ]);
  });

  it("l'entier maximal d'une colonne passe, un de plus est refusé sans rien écrire", () => {
    const product = draft();

    expect(product.changePrice("v-default", STORED_INTEGER_MAX, AT)).not.toBeNull();
    expect(() => product.changePrice("v-default", STORED_INTEGER_MAX + 1, LATER)).toThrow(
      InvalidPriceError,
    );
    expect(product.variant("v-default").priceCents).toBe(STORED_INTEGER_MAX);
    expect(product.toPersistence().priceChanges).toHaveLength(1);
  });

  it.each([12.5, Number.NaN, Number.POSITIVE_INFINITY, STORED_INTEGER_MAX + 1])(
    "le lot refuse %d sans rien changer ni inscrire",
    (cents) => {
      const product = oneTee();
      const before = structuredClone(product.toPersistence());

      expect(() => product.changePrices(["v-1", "v-2"], cents, LATER)).toThrow(InvalidPriceError);

      expect(product.toPersistence()).toEqual(before);
    },
  );

  it("relu, un produit n'a pas d'historique à rejouer : seul le geste présent s'inscrit", () => {
    const product = oneTee();
    const again = Product.rehydrate({ ...product.toPersistence(), priceChanges: [] });

    expect(again.changePrice("v-1", 2500, LATER)).toBeNull();
    expect(again.toPersistence().priceChanges).toEqual([]);
    again.changePrice("v-1", 2600, LATER);
    expect(again.toPersistence().priceChanges).toEqual([
      { variantId: "v-1", at: LATER, fromCents: 2500, toCents: 2600 },
    ]);
  });
});

describe("Product.changePrices — le lot, tout ou rien", () => {
  function threeTee() {
    const product = oneTee();
    product.addVariant("v-3", request({ sizeIds: sizeIds("L"), colourIds: colourIds("Noir") }));
    return product;
  }

  it("une déclinaison arrêtée au milieu du lot refuse tout : aucun prix ne bouge", () => {
    const product = threeTee();
    product.discontinueVariant("v-2");
    const before = structuredClone(product.toPersistence());

    expect(() => product.changePrices(["v-1", "v-2", "v-3"], 3000, LATER)).toThrow(
      VariantDiscontinuedError,
    );

    expect(product.toPersistence()).toEqual(before);
  });

  it("une déclinaison supprimée est introuvable, le lot ne bouge pas", () => {
    const product = threeTee();
    product.discontinueVariant("v-2");
    product.deleteVariant("v-2");
    const before = structuredClone(product.toPersistence());

    expect(() => product.changePrices(["v-1", "v-2"], 3000, LATER)).toThrow(VariantNotFoundError);

    expect(product.toPersistence()).toEqual(before);
  });

  it("au prix déjà en place, ou sans identifiant, le lot ne change et n'inscrit rien", () => {
    const product = threeTee();
    const recorded = product.toPersistence().priceChanges.length;

    expect(product.changePrices(["v-1", "v-3"], 2500, LATER)).toEqual([]);
    expect(product.changePrices([], 2500, LATER)).toEqual([]);

    expect(product.toPersistence().priceChanges).toHaveLength(recorded);
  });

  it("un produit archivé refuse le lot", () => {
    const product = threeTee();
    product.archive();

    expect(() => product.changePrices(["v-1"], 3000, LATER)).toThrow(ProductArchivedError);
  });
});

describe("Product — archivé ou supprimé, aucun geste sur les déclinaisons", () => {
  const gestures: readonly [string, (product: ReturnType<typeof oneTee>) => unknown][] = [
    [
      "addVariant",
      (p) => p.addVariant("v-x", request({ sizeIds: sizeIds("L"), colourIds: colourIds("Noir") })),
    ],
    ["generateVariants", (p) => p.generateVariants(request(), idsFrom("g"))],
    ["setDefaultVariant", (p) => p.setDefaultVariant("v-2")],
    ["discontinueVariant", (p) => p.discontinueVariant("v-2")],
    ["reactivateVariant", (p) => p.reactivateVariant("v-2")],
    ["deleteVariant", (p) => p.deleteVariant("v-2")],
    ["changePrice", (p) => p.changePrice("v-1", 100, LATER)],
    ["changePrices", (p) => p.changePrices(["v-1"], 100, LATER)],
  ];

  it.each(gestures)("%s sur un archivé : refusé, rien n'a bougé", (_, gesture) => {
    const product = oneTee();
    product.archive();
    const before = structuredClone(product.toPersistence());

    expect(() => gesture(product)).toThrow(ProductArchivedError);

    expect(product.toPersistence()).toEqual(before);
  });

  it.each(gestures)("%s sur un supprimé : le produit n'existe plus", (_, gesture) => {
    const product = oneTee();
    product.archive();
    product.delete();

    expect(() => gesture(product)).toThrow(ProductNotFoundError);
  });
});

describe("Product — SKU au-delà de cent déclinaisons", () => {
  it("le rang passe à trois chiffres sans jamais répéter un SKU", () => {
    const product = tee(
      ["Noir", "Blanc", "Vert", "Rouge", "Bleu", "Ecru"],
      [format("f-a", "A"), format("f-b", "B"), format("f-c", "C"), format("f-d", "D")],
    );

    const created = product.generateVariants(
      request({ formatIds: ["f-a", "f-b", "f-c", "f-d"] }),
      idsFrom(),
    );

    expect(created).toHaveLength(120);
    expect(created[0]?.sku).toBe("FS-ABCDEF-XS-01");
    expect(created[99]?.sku).toMatch(/-100$/u);
    expect(new Set(created.map((v) => v.sku)).size).toBe(120);
  });
});
