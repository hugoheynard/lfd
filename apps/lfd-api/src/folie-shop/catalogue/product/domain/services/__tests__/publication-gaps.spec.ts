import { Parcel } from "../../../../shared/domain/parcel.js";
import {
  adultChart,
  AT,
  colourIds,
  draft,
  facts,
  idsFrom,
  sizeIds,
  tee,
} from "../../entities/__tests__/product-fixtures.js";
import {
  BLACK_FRONT,
  FRONT,
  GOODIES,
  idOf,
  readyMug,
  readyTee,
  skuOf,
  TEXTILE,
} from "../../entities/__tests__/publication-fixtures.js";
import type { Product } from "../../entities/product.js";
import { brokenGaps, publicationGaps, type PublicationGap } from "../publication-gaps.js";

const kinds = (gaps: readonly PublicationGap[]) => gaps.map((gap) => gap.kind);

function gapsOf(product: Product, category = TEXTILE): PublicationGap[] {
  return publicationGaps(product, category, facts());
}

describe("publicationGaps — un produit complet", () => {
  it("ne trouve rien à un t-shirt complet, ni à un mug complet", () => {
    expect(gapsOf(readyTee())).toEqual([]);
    expect(gapsOf(readyMug(), GOODIES)).toEqual([]);
  });
});

describe("publicationGaps — chaque manque, isolé", () => {
  it("aucune déclinaison en vente : un t-shirt né avec ses axes, avant la grille", () => {
    const product = tee(["Noir"]);
    product.presentation.setGallery([FRONT]);
    product.address.changeSlug("t-shirt");

    expect(kinds(gapsOf(product, GOODIES))).toEqual(["no_active_variant"]);
  });

  it("une déclinaison sans prix, citée par son SKU", () => {
    const product = readyMug();
    const mug = draft("prod-2", "FS-MUG002");
    mug.variantDetails().setPackage("v-default", product.variant("v-default").parcel);
    mug.presentation.setGallery([FRONT]);
    mug.address.changeSlug("mug-2");

    const [gap] = gapsOf(mug, GOODIES);
    expect(gap).toMatchObject({
      kind: "variants_without_price",
      skus: [mug.variant("v-default").sku],
    });
    expect(gap?.message).toContain(mug.variant("v-default").sku);
  });

  it("un prix de 0 € est un prix : un goodie offert se publie", () => {
    const product = readyMug();
    product.changePrice("v-default", 0, AT);

    expect(gapsOf(product, GOODIES)).toEqual([]);
  });

  it("un axe exigé que le produit ne déclare pas, nommé avec la catégorie", () => {
    const product = readyMug();

    const gaps = gapsOf(product, { ...GOODIES, requiredAxes: ["colour"] });
    expect(gaps).toEqual([expect.objectContaining({ kind: "axis_not_declared", axis: "colour" })]);
    expect(gaps[0]?.message).toContain("« Goodies » exige un axe couleur");
  });

  it("une déclinaison nue d'un mug devenu coloré bloque, même sans axe exigé", () => {
    const product = readyMug();
    product.declareAxes({
      sizeChart: null,
      colourIds: colourIds("Noir"),
      colours: facts().colours,
      formats: [],
    });
    product.presentation.setColourMedia("colour-Noir", [BLACK_FRONT], "Noir");

    expect(gapsOf(product, GOODIES)).toEqual([
      expect.objectContaining({
        kind: "variants_missing_axis_value",
        axis: "colour",
        skus: [product.variant("v-default").sku],
      }),
    ]);
  });

  it("une déclinaison arrêtée ne compte plus : ni prix, ni axe, ni poids à fournir", () => {
    const product = readyMug();
    product.declareAxes({
      sizeChart: null,
      colourIds: colourIds("Noir"),
      colours: facts().colours,
      formats: [],
    });
    const [noir] = product.generateVariants(
      {
        sizeIds: [],
        colourIds: colourIds("Noir"),
        formatIds: [],
        priceCents: 1300,
        facts: facts(),
        at: AT,
      },
      idsFrom(),
    );
    product.setDefaultVariant(noir?.id ?? "");
    product.discontinueVariant("v-default");
    product.variantDetails().setPackage(noir?.id ?? "", product.variant("v-default").parcel);
    product.presentation.setColourMedia("colour-Noir", [BLACK_FRONT], "Noir");

    expect(gapsOf(product, GOODIES)).toEqual([]);
  });

  it("une composition exigée par le gabarit", () => {
    const product = readyTee();
    product.presentation.setGarment({ ...product.presentation.garment, composition: null });

    expect(kinds(gapsOf(product))).toEqual(["composition_missing"]);
    expect(kinds(gapsOf(product, { ...TEXTILE, requiresComposition: false }))).toEqual([]);
  });

  it("un poids : ni le sien, ni celui de la catégorie", () => {
    const product = readyTee();
    const withoutParcel = { ...TEXTILE, defaultParcel: null };

    const [gap] = gapsOf(product, withoutParcel);
    expect(gap).toMatchObject({ kind: "variants_without_weight" });
    expect(gap?.message).toContain("« T-shirts »");
    const parcel = Parcel.of({ lengthMm: 300, widthMm: 200, heightMm: 20, weightGrams: 180 });
    product.variantDetails().setPackages(
      product.variants.map((variant) => variant.id),
      parcel,
    );
    expect(gapsOf(product, withoutParcel)).toEqual([]);
  });

  it("aucune image du tout", () => {
    const product = readyMug();
    product.presentation.setGallery([]);

    expect(kinds(gapsOf(product, GOODIES))).toEqual(["no_image"]);
  });

  it("une couleur en vente sans image, nommée", () => {
    const product = readyTee();
    product.presentation.setColourMedia("colour-Vert", [], "Vert");

    const gaps = gapsOf(product);
    expect(gaps).toEqual([
      expect.objectContaining({
        kind: "colours_without_image",
        colours: [{ id: "colour-Vert", name: "Vert" }],
      }),
    ]);
    expect(gaps[0]?.message).toContain("Vert");
  });

  it("une image de couleur seule suffit à « au moins une image »", () => {
    const product = readyTee();
    product.presentation.setGallery([]);

    expect(gapsOf(product)).toEqual([]);
  });

  it("aucune adresse", () => {
    const product = draft();
    product.changePrice("v-default", 1000, AT);
    product.presentation.setGallery([FRONT]);

    expect(kinds(gapsOf(product, { ...GOODIES, defaultParcel: TEXTILE.defaultParcel }))).toEqual([
      "slug_missing",
    ]);
  });
});

describe("publicationGaps — les frontières de ce qui compte", () => {
  it("une déclinaison supprimée est ignorée, comme une arrêtée : ni prix ni poids à fournir", () => {
    const product = readyTee();
    product.generateVariants(
      {
        sizeIds: sizeIds("L"),
        colourIds: colourIds("Noir"),
        formatIds: [],
        priceCents: null,
        facts: facts(),
        at: AT,
      },
      idsFrom("w"),
    );
    expect(kinds(gapsOf(product))).toEqual(["variants_without_price"]);

    const id = idOf(product, "L", "Noir");
    product.discontinueVariant(id);
    product.deleteVariant(id);

    expect(gapsOf(product)).toEqual([]);
  });

  it("une couleur de l'axe que plus aucune déclinaison en vente ne porte n'exige pas d'image", () => {
    const product = readyTee();
    product.presentation.setColourMedia("colour-Vert", [], "Vert");
    for (const size of ["S", "M"]) {
      product.discontinueVariant(idOf(product, size, "Vert"));
    }

    expect(gapsOf(product)).toEqual([]);
  });

  it("la galerie générale seule ne suffit pas à un produit qui a un axe couleur", () => {
    const product = readyTee();
    product.presentation.setColourMedia("colour-Noir", [], "Noir");
    product.presentation.setColourMedia("colour-Vert", [], "Vert");

    const gaps = gapsOf(product);
    expect(kinds(gaps)).toEqual(["colours_without_image"]);
    expect(gaps[0]).toMatchObject({
      colours: [
        { id: "colour-Noir", name: "Noir" },
        { id: "colour-Vert", name: "Vert" },
      ],
    });
  });

  it("une couleur inconnue des faits est citée par son identifiant, jamais omise", () => {
    const product = readyTee();
    product.presentation.setColourMedia("colour-Vert", [], "Vert");

    expect(publicationGaps(product, TEXTILE, facts({ colours: [] }))).toEqual([
      expect.objectContaining({ colours: [{ id: "colour-Vert", name: "colour-Vert" }] }),
    ]);
  });

  it("un colis propre à UNE déclinaison ne dispense pas les autres quand la catégorie n'en a pas", () => {
    const product = readyTee();
    const own = Parcel.of({ lengthMm: 100, widthMm: 100, heightMm: 10, weightGrams: 90 });
    product.variantDetails().setPackage(idOf(product, "S", "Noir"), own);

    const gaps = gapsOf(product, { ...TEXTILE, defaultParcel: null });
    const skus = gaps.flatMap((gap) => ("skus" in gap ? gap.skus : []));
    expect(kinds(gaps)).toEqual(["variants_without_weight"]);
    expect(skus).not.toContain(skuOf(product, "S", "Noir"));
    expect(skus).toHaveLength(3);
  });

  it("un gabarit sans exigence ne réclame rien à un t-shirt complet", () => {
    expect(gapsOf(readyTee(), { ...GOODIES, defaultParcel: TEXTILE.defaultParcel })).toEqual([]);
  });

  it("un axe déclaré mais non exigé bloque une déclinaison nue, axe par axe dans l'ordre taille puis couleur", () => {
    const product = readyMug();
    product.declareAxes({
      sizeChart: adultChart(),
      colourIds: colourIds("Noir"),
      colours: facts().colours,
      formats: [],
    });
    product.presentation.setColourMedia("colour-Noir", [BLACK_FRONT], "Noir");

    const gaps = gapsOf(product, GOODIES);
    expect(gaps.map((gap) => ("axis" in gap ? `${gap.kind}:${gap.axis}` : gap.kind))).toEqual([
      "variants_missing_axis_value:size",
      "variants_missing_axis_value:colour",
    ]);
  });

  it("deux évaluations du même produit rendent les mêmes manques, dans le même ordre", () => {
    const product = tee(["Noir", "Vert"]);

    expect(gapsOf(product)).toEqual(gapsOf(product));
  });
});

describe("publicationGaps — leur combinaison", () => {
  it("un t-shirt brouillon nu les dit tous, dans l'ordre de l'écran", () => {
    const product = tee(["Noir", "Vert"]);
    product.generateVariants(
      {
        sizeIds: sizeIds("S"),
        colourIds: colourIds("Noir", "Vert"),
        formatIds: [],
        priceCents: null,
        facts: facts(),
        at: AT,
      },
      idsFrom(),
    );

    expect(
      kinds(
        gapsOf(product, {
          ...TEXTILE,
          requiredAxes: ["size", "colour", "format"],
          defaultParcel: null,
        }),
      ),
    ).toEqual([
      "variants_without_price",
      "axis_not_declared",
      "composition_missing",
      "variants_without_weight",
      "no_image",
      "colours_without_image",
      "slug_missing",
    ]);
  });
});

describe("brokenGaps — ce qu'un geste a cassé", () => {
  it("un manque neuf, ou un SKU de plus dans un manque existant", () => {
    const product = readyTee();
    product.presentation.setColourMedia("colour-Vert", [], "Vert");
    const before = gapsOf(product);
    product.presentation.setColourMedia("colour-Noir", [], "Noir");
    product.presentation.setGallery([]);
    const after = gapsOf(product);

    expect(kinds(brokenGaps(before, after))).toEqual(["no_image", "colours_without_image"]);
  });

  it("un manque déjà là, identique ou réduit, ne compte pas", () => {
    const product = readyTee();
    product.presentation.setColourMedia("colour-Vert", [], "Vert");
    product.presentation.setColourMedia("colour-Noir", [], "Noir");
    const before = gapsOf(product);
    product.presentation.setColourMedia("colour-Noir", [BLACK_FRONT], "Noir");

    expect(brokenGaps(before, gapsOf(product))).toEqual([]);
    expect(brokenGaps(before, before)).toEqual([]);
  });

  it("un axe manquant de plus est un manque neuf, même si un autre axe manquait déjà", () => {
    const mug = readyMug();
    const before = gapsOf(mug, { ...GOODIES, requiredAxes: ["colour"] });
    const after = gapsOf(mug, { ...GOODIES, requiredAxes: ["colour", "format"] });

    expect(brokenGaps(before, after)).toEqual([
      expect.objectContaining({ kind: "axis_not_declared", axis: "format" }),
    ]);
  });

  it("une déclinaison de plus sans prix casse ; la même, déjà sans prix, non", () => {
    const product = readyTee();
    product.discontinueVariant(idOf(product, "M", "Vert"));
    const before = gapsOf(product);
    product.reactivateVariant(idOf(product, "M", "Vert"));
    product.generateVariants(
      {
        sizeIds: sizeIds("L"),
        colourIds: colourIds("Noir"),
        formatIds: [],
        priceCents: null,
        facts: facts(),
        at: AT,
      },
      idsFrom("w"),
    );
    const after = gapsOf(product);

    expect(brokenGaps(before, after)).toEqual([
      expect.objectContaining({
        kind: "variants_without_price",
        skus: [skuOf(product, "L", "Noir")],
      }),
    ]);
    expect(brokenGaps(after, after)).toEqual([]);
  });
});

describe("brokenGaps — les frontières", () => {
  it("un manque qui disparaît ne casse rien ; tout est réparé, rien n'est cassé", () => {
    const product = readyTee();
    product.presentation.setGallery([]);
    product.presentation.setColourMedia("colour-Vert", [], "Vert");
    const before = gapsOf(product);

    expect(before.length).toBeGreaterThan(0);
    expect(brokenGaps(before, [])).toEqual([]);
    expect(brokenGaps([], [])).toEqual([]);
  });

  it("un manque du produit entier déjà là, sans SKU ni couleur, ne bloque pas", () => {
    const withoutImage = readyMug();
    withoutImage.presentation.setGallery([]);
    const before = gapsOf(withoutImage, GOODIES);

    expect(kinds(before)).toEqual(["no_image"]);
    expect(brokenGaps(before, gapsOf(withoutImage, GOODIES))).toEqual([]);
  });

  it("un type de manque jamais vu avant est cassé, même quand un autre existait déjà", () => {
    const mug = readyMug();
    mug.presentation.setGallery([]);
    const before = gapsOf(mug, GOODIES);
    const after = gapsOf(mug, { ...GOODIES, requiresComposition: true });

    expect(kinds(brokenGaps(before, after))).toEqual(["composition_missing"]);
  });

  it("une couleur de plus sans image casse ; le même manque sur une couleur de moins, non", () => {
    const product = readyTee();
    product.presentation.setColourMedia("colour-Vert", [], "Vert");
    const one = gapsOf(product);
    product.presentation.setColourMedia("colour-Noir", [], "Noir");
    const two = gapsOf(product);

    const broken = brokenGaps(one, two);
    expect(broken).toHaveLength(1);
    const colours = broken[0] !== undefined && "colours" in broken[0] ? broken[0].colours : [];
    expect(colours).toContainEqual({ id: "colour-Noir", name: "Noir" });
    expect(brokenGaps(two, one)).toEqual([]);
  });

  it("un manque qui change de SKU sans grossir (l'un guéri, un autre cassé) est cassé", () => {
    const product = readyTee();
    const unpriced = (size: string, prefix: string) =>
      product.generateVariants(
        {
          sizeIds: sizeIds(size),
          colourIds: colourIds("Noir"),
          formatIds: [],
          priceCents: null,
          facts: facts(),
          at: AT,
        },
        idsFrom(prefix),
      );
    unpriced("L", "w");
    const before = gapsOf(product);
    product.discontinueVariant(idOf(product, "L", "Noir"));
    unpriced("XL", "x");

    expect(brokenGaps(before, gapsOf(product))).toEqual([
      expect.objectContaining({ skus: [skuOf(product, "XL", "Noir")] }),
    ]);
  });
});
