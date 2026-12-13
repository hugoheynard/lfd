import { InvalidSeoTextError, InvalidSlugError } from "../../../../shared/domain/shared-errors.js";
import { ProductArchivedError } from "../../errors/product-errors.js";
import { Product } from "../product.js";
import { AT, draft, TEES } from "./product-fixtures.js";

function reloaded(product: Product): Product {
  return Product.rehydrate(product.toPersistence());
}

describe("Product.address — l'adresse de la page", () => {
  it("un brouillon naît sans adresse, ou avec celle qu'on lui donne", () => {
    expect(draft().address.slug).toBeNull();
    const named = Product.draft({
      id: "prod-2",
      code: "FS-ZZZZZZ",
      name: { fr: "Mug" },
      category: TEES,
      axes: null,
      defaultVariantId: "v-2",
      at: AT,
      slug: "mug-folie",
    });
    expect(reloaded(named).address.slug).toBe("mug-folie");
  });

  it("refuse une adresse mal formée, au brouillon comme au changement", () => {
    expect(() =>
      Product.draft({
        id: "prod-2",
        code: "FS-ZZZZZZ",
        name: { fr: "Mug" },
        category: TEES,
        axes: null,
        defaultVariantId: "v-2",
        at: AT,
        slug: "Mug Folie",
      }),
    ).toThrow(InvalidSlugError);
    expect(() => draft().address.changeSlug("-mug")).toThrow(InvalidSlugError);
  });

  it("garde chaque ancienne adresse ; la reprendre la remet en service ; la même ne change rien", () => {
    const product = draft();
    product.address.changeSlug("t-shirt");
    product.address.changeSlug("t-shirt-folie");
    product.address.changeSlug("t-shirt-folie-noir");

    const relu = reloaded(product);
    expect(relu.address.slug).toBe("t-shirt-folie-noir");
    expect([...relu.address.formerSlugs].sort()).toEqual(["t-shirt", "t-shirt-folie"]);
    expect(relu.address.changeSlug("t-shirt-folie-noir")).toBe(false);
    expect(relu.address.changeSlug("t-shirt")).toBe(true);
    expect([...relu.address.formerSlugs].sort()).toEqual(["t-shirt-folie", "t-shirt-folie-noir"]);
  });

  it("un archivé ne change pas d'adresse", () => {
    const product = draft();
    product.archive();

    expect(() => product.address.changeSlug("mug")).toThrow(ProductArchivedError);
    expect(() => product.address.setSeo(null, null)).toThrow(ProductArchivedError);
  });
});

describe("Product.address — les textes pour les moteurs de recherche", () => {
  it("pose un titre et une description traduisibles ; les mêmes ne changent rien", () => {
    const product = draft();

    expect(product.address.setSeo({ fr: "T-shirt Folie", en: "Folie tee" }, null)).toBe(true);
    expect(product.address.setSeo({ fr: "T-shirt Folie", en: "Folie tee" }, null)).toBe(false);
    expect(reloaded(product).address.seo.title).toEqual({ fr: "T-shirt Folie", en: "Folie tee" });
  });

  it("refuse un titre au-delà de 70 caractères", () => {
    expect(() => draft().address.setSeo({ fr: "x".repeat(71) }, null)).toThrow(InvalidSeoTextError);
  });
});
