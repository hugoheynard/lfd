import {
  ProductNotPublishableError,
  ProductNotPublishedError,
  ProductPublishedError,
  PublishedProductWouldBreakError,
} from "../../errors/publication-errors.js";
import {
  ProductArchivedError,
  ProductCategoryNotActiveError,
  ProductNotFoundError,
} from "../../errors/product-errors.js";
import type { PublicationFacts } from "../../ports/publication-requirements.js";
import { Product } from "../product.js";
import { AT, colourIds, draft, facts, idsFrom, sizeIds, TEES } from "./product-fixtures.js";
import {
  GOODIES,
  idOf,
  readyMug,
  readyTee,
  rules,
  skuOf,
  TEXTILE,
} from "./publication-fixtures.js";

function reloaded(product: Product): Product {
  return Product.rehydrate(product.toPersistence());
}

/** Un produit en ligne, relu comme le dépôt le rendrait. */
function published(product: Product, facts: PublicationFacts = rules()): Product {
  product.publication.publish(facts);
  return reloaded(product);
}

/**
 * Le chemin d'un geste sur un produit en ligne (`changeProduct`) : les
 * manques relevés avant, le geste, puis la garde de l'agrégat.
 */
function underRule(
  product: Product,
  gesture: (product: Product) => void,
  after: PublicationFacts = rules(),
  before: PublicationFacts = rules(),
): void {
  const gaps = product.publication.gaps(before);
  gesture(product);
  product.publication.assertKept(gaps, after);
}

describe("Product.publication — publier", () => {
  it("met en ligne un t-shirt complet, et le relit en ligne ; republier ne fait rien", () => {
    const product = published(readyTee());

    expect(product.status).toBe("published");
    expect(product.publication.publish(rules())).toBe(false);
  });

  it("met en ligne un mug complet sous le gabarit Goodies", () => {
    expect(published(readyMug(), rules(GOODIES)).status).toBe("published");
  });

  it("refuse avec la liste des manques, en clair et en données ; rien ne change", () => {
    const product = draft();

    let refusal: unknown = null;
    try {
      product.publication.publish(rules(GOODIES));
    } catch (error: unknown) {
      refusal = error;
    }

    expect(refusal).toBeInstanceOf(ProductNotPublishableError);
    const gaps = refusal instanceof ProductNotPublishableError ? refusal.gaps : [];
    expect(gaps.map((gap) => gap.kind)).toEqual([
      "variants_without_price",
      "variants_without_weight",
      "no_image",
      "slug_missing",
    ]);
    expect(refusal).toMatchObject({ facts: { gapCount: 4 } });
    const message = refusal instanceof Error ? refusal.message : "";
    expect(message).toContain("« T-shirt Folie » ne peut pas être mis en ligne");
    expect(message).toContain("aucune adresse de page");
    expect(product.status).toBe("draft");
  });

  it("refuse un archivé : il se restaure d'abord", () => {
    const product = readyTee();
    product.archive();

    expect(() => product.publication.publish(rules())).toThrow(ProductArchivedError);
  });
});

describe("Product.publication — dépublier, archiver, restaurer", () => {
  it("dépublier remet en brouillon ; un brouillon ne se dépublie pas", () => {
    const product = published(readyTee());

    product.publication.unpublish();

    expect(product.status).toBe("draft");
    expect(() => product.publication.unpublish()).toThrow(ProductNotPublishedError);
  });

  it("un produit en ligne ne s'archive pas : dépubliez-le d'abord", () => {
    const product = published(readyTee());

    expect(() => product.archive()).toThrow(ProductPublishedError);
    expect(() => product.archive()).toThrow(/dépubliez-le d'abord/u);
    product.publication.unpublish();
    expect(product.archive()).toBe(true);
  });

  it("restaurer un archivé le rend en brouillon, jamais en ligne", () => {
    const product = published(readyTee());
    product.publication.unpublish();
    product.archive();

    expect(product.restore(TEES)).toBe(true);
    expect(product.status).toBe("draft");
  });

  it("un archivé ne se dépublie pas", () => {
    const product = readyTee();
    product.archive();

    expect(() => product.publication.unpublish()).toThrow(ProductNotPublishedError);
  });
});

describe("Product.publication — un produit en ligne reste modifiable, sous la règle", () => {
  it("accepte ce qui ne casse rien : renommer, changer un prix, une adresse, une image de plus", () => {
    const product = published(readyTee());

    underRule(product, (tee) => {
      tee.rename({ fr: "T-shirt Folie 2" });
      tee.changePrice(idOf(tee, "S", "Noir"), 2900, AT);
      tee.address.changeSlug("t-shirt-folie-2");
      tee.presentation.setGallery(["https://media.test/face.webp", "https://media.test/dos.webp"]);
      tee.discontinueVariant(idOf(tee, "M", "Vert"));
    });

    expect(product.status).toBe("published");
  });

  it("refuse de retirer la dernière image d'une couleur en vente", () => {
    const product = published(readyTee());

    expect(() =>
      underRule(product, (tee) => tee.presentation.setColourMedia("colour-Vert", [], "Vert")),
    ).toThrow(PublishedProductWouldBreakError);
  });

  it("refuse d'effacer la composition que le gabarit exige", () => {
    const product = published(readyTee());

    expect(() =>
      underRule(product, (tee) =>
        tee.presentation.setGarment({ ...tee.presentation.garment, composition: null }),
      ),
    ).toThrow(/est en ligne, et ce geste le laisserait incomplet/u);
  });

  it("refuse une déclinaison neuve sans prix, ou d'une couleur sans image", () => {
    const product = published(readyTee());
    const add = (colour: string, price: number | null) => (tee: Product) => {
      tee.generateVariants(
        {
          sizeIds: sizeIds("L"),
          colourIds: colourIds(colour),
          formatIds: [],
          priceCents: price,
          facts: facts(),
          at: AT,
        },
        idsFrom("w"),
      );
    };

    expect(() => underRule(reloaded(product), add("Noir", null))).toThrow(
      PublishedProductWouldBreakError,
    );
    expect(() =>
      underRule(reloaded(product), (tee) => {
        tee.declareAxes({
          sizeChart: facts().sizeChart,
          colourIds: colourIds("Noir", "Vert", "Rouge"),
          colours: facts().colours,
          formats: [],
        });
        add("Rouge", 2500)(tee);
      }),
    ).toThrow(/Rouge/u);
  });

  it("refuse de retirer le colis d'une déclinaison quand la catégorie n'en a pas", () => {
    const product = published(readyMug(), rules(GOODIES));

    expect(() =>
      underRule(
        product,
        (mug) => mug.variantDetails().setPackage("v-default", null),
        rules(GOODIES),
        rules(GOODIES),
      ),
    ).toThrow(PublishedProductWouldBreakError);
  });

  it("refuse de ranger le produit dans une catégorie dont le gabarit ne le tient plus", () => {
    const product = published(readyTee());
    const formats = { ...TEXTILE, id: "cat-affiches", requiredAxes: ["format" as const] };

    expect(() =>
      underRule(
        product,
        (tee) => tee.placement.moveTo({ id: "cat-affiches", name: "Affiches", status: "active" }),
        rules(formats),
      ),
    ).toThrow(/exige un axe format/u);
  });

  it("un manque déjà là (le gabarit a changé depuis la publication) ne bloque pas un autre geste", () => {
    const product = published(readyTee());
    const stricter = rules({ ...TEXTILE, requiredAxes: ["size", "colour", "format"] });

    underRule(product, (tee) => tee.rename({ fr: "T-shirt Folie" + " bis" }), stricter, stricter);

    expect(product.name.fr).toBe("T-shirt Folie bis");
  });

  it("dépublier puis casser : la garde ne vise que ce qui est en ligne", () => {
    const product = published(readyTee());

    underRule(product, (tee) => {
      tee.publication.unpublish();
      tee.presentation.setColourMedia("colour-Vert", [], "Vert");
    });

    expect(product.status).toBe("draft");
    expect(skuOf(product, "S", "Vert")).not.toBe("");
  });
});

describe("Product.publication — les frontières du cycle de vie", () => {
  it("restaurer un produit en ligne ou en brouillon ne fait rien, et ne le met jamais en brouillon", () => {
    const product = published(readyTee());

    expect(product.restore(TEES)).toBe(false);
    expect(product.status).toBe("published");
    product.publication.unpublish();
    expect(product.restore(TEES)).toBe(false);
    expect(product.status).toBe("draft");
  });

  it("restaurer deux fois : le second geste ne fait rien", () => {
    const product = readyTee();
    product.archive();

    expect(product.restore(TEES)).toBe(true);
    expect(product.restore(TEES)).toBe(false);
    expect(product.status).toBe("draft");
  });

  it("restaurer vers une catégorie archivée ou supprimée refuse, et le produit reste archivé", () => {
    for (const status of ["archived", "deleted"] as const) {
      const product = readyTee();
      product.archive();

      expect(() => product.restore({ ...TEES, status })).toThrow(ProductCategoryNotActiveError);
      expect(product.status).toBe("archived");
    }
  });

  it("un supprimé n'existe plus : ni publier, ni dépublier", () => {
    const product = readyTee();
    product.archive();
    product.delete();

    expect(() => product.publication.publish(rules())).toThrow(ProductNotFoundError);
    expect(() => product.publication.unpublish()).toThrow(ProductNotFoundError);
  });

  it("republier un produit en ligne ne fait rien, même si le gabarit s'est durci depuis", () => {
    const product = published(readyTee());
    const stricter = rules({ ...TEXTILE, requiredAxes: ["size", "colour", "format"] });

    expect(product.publication.publish(stricter)).toBe(false);
    expect(product.status).toBe("published");
  });

  it("dépublier puis republier rend le produit en ligne, et la règle s'applique à nouveau", () => {
    const product = published(readyTee());
    product.publication.unpublish();
    product.presentation.setColourMedia("colour-Vert", [], "Vert");

    expect(() => product.publication.publish(rules())).toThrow(ProductNotPublishableError);
    expect(product.status).toBe("draft");
    product.presentation.setColourMedia("colour-Vert", ["https://media.test/vert.webp"], "Vert");
    expect(product.publication.publish(rules())).toBe(true);
  });

  it("changer d'adresse un produit en ligne le laisse en ligne et garde l'ancienne après relecture", () => {
    const product = published(readyTee());

    underRule(product, (tee) => tee.address.changeSlug("t-shirt-folie-2"));

    const relu = reloaded(product);
    expect(relu.status).toBe("published");
    expect(relu.address.slug).toBe("t-shirt-folie-2");
    expect(relu.address.formerSlugs).toEqual(["t-shirt-folie"]);
  });
});

describe("Product.placement — d'un produit en ligne", () => {
  const MUGS = { id: "cat-mugs", name: "Mugs", status: "active" } as const;

  it("refuse une catégorie archivée ou supprimée : il reste où il est, en ligne", () => {
    for (const status of ["archived", "deleted"] as const) {
      const product = published(readyTee());

      expect(() => product.placement.moveTo({ ...MUGS, status })).toThrow(
        ProductCategoryNotActiveError,
      );
      expect(product.categoryId).toBe(TEES.id);
      expect(product.status).toBe("published");
    }
  });

  it("ranger dans la catégorie où il est ne fait rien, ni ne passe par la garde", () => {
    const product = published(readyTee());

    expect(product.placement.moveTo(TEES)).toBe(false);
  });

  it("vers un gabarit moins exigeant : accepté, aucun manque neuf", () => {
    const product = published(readyTee());

    underRule(
      product,
      (tee) => tee.placement.moveTo(MUGS),
      rules({ ...GOODIES, id: MUGS.id, defaultParcel: TEXTILE.defaultParcel }),
    );

    expect(product.categoryId).toBe(MUGS.id);
  });

  it("vers un gabarit qui exige la composition d'un produit qui n'en a pas : refusé", () => {
    const product = published(readyMug(), rules(GOODIES));

    expect(() =>
      underRule(
        product,
        (mug) => mug.placement.moveTo(MUGS),
        rules({ ...GOODIES, id: MUGS.id, requiresComposition: true }),
        rules(GOODIES),
      ),
    ).toThrow(/exige une composition/u);
  });

  it("vers un gabarit plus exigeant dont le manque existait déjà : accepté", () => {
    const product = published(readyMug(), rules(GOODIES));
    const before = rules({ ...GOODIES, requiresComposition: true });

    underRule(
      product,
      (mug) => mug.placement.moveTo(MUGS),
      rules({ ...GOODIES, id: MUGS.id, requiresComposition: true }),
      before,
    );

    expect(product.categoryId).toBe(MUGS.id);
  });
});
