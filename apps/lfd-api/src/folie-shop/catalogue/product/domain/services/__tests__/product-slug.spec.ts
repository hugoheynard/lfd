import { ProductSlugTakenError } from "../../errors/publication-errors.js";
import {
  assertProductSlugFree,
  resolveProductSlug,
  type ProductSlugHolder,
} from "../product-slug.js";

const holder = (overrides: Partial<ProductSlugHolder> = {}): ProductSlugHolder => ({
  productId: "prod-1",
  name: "T-shirt Folie",
  status: "published",
  currentSlug: "t-shirt-folie",
  current: true,
  ...overrides,
});

describe("assertProductSlugFree — une adresse n'est jamais reprise", () => {
  it("une adresse libre, ou à soi, passe", () => {
    expect(() => assertProductSlugFree("neuve", null, "prod-2")).not.toThrow();
    expect(() =>
      assertProductSlugFree("ancienne", holder({ current: false }), "prod-1"),
    ).not.toThrow();
  });

  it("reprendre sa propre adresse passe quel que soit l'état du produit, courante ou ancienne", () => {
    for (const status of ["draft", "published", "archived", "deleted"] as const) {
      for (const current of [true, false]) {
        expect(() =>
          assertProductSlugFree("t-shirt-folie", holder({ status, current }), "prod-1"),
        ).not.toThrow();
      }
    }
  });

  it("refuse l'adresse courante d'un autre produit, en le nommant", () => {
    expect(() => assertProductSlugFree("t-shirt-folie", holder(), "prod-2")).toThrow(
      /est celle du produit « T-shirt Folie » \(en ligne\)/u,
    );
  });

  it("refuse une ancienne adresse d'un autre produit", () => {
    expect(() =>
      assertProductSlugFree("ancienne", holder({ current: false, status: "draft" }), "prod-2"),
    ).toThrow(/ancienne adresse du produit « T-shirt Folie » \(brouillon\)/u);
  });

  it("refuse l'adresse d'un produit supprimé", () => {
    expect(() =>
      assertProductSlugFree("t-shirt-folie", holder({ status: "deleted" }), "prod-2"),
    ).toThrow(ProductSlugTakenError);
    expect(() =>
      assertProductSlugFree("t-shirt-folie", holder({ status: "deleted" }), "prod-2"),
    ).toThrow(/a appartenu au produit supprimé/u);
  });
});

describe("resolveProductSlug — ce que la boutique fait d'une adresse", () => {
  it("l'adresse courante d'un produit en ligne : sa page", () => {
    expect(resolveProductSlug(holder())).toEqual({ kind: "current", productId: "prod-1" });
  });

  it("une ancienne adresse d'un produit en ligne : une redirection vers la courante", () => {
    expect(resolveProductSlug(holder({ current: false }))).toEqual({
      kind: "redirect",
      productId: "prod-1",
      to: "t-shirt-folie",
    });
  });

  it("un produit en ligne sans adresse courante (corruption) ne désigne rien plutôt que de rediriger vers null", () => {
    expect(resolveProductSlug(holder({ currentSlug: null }))).toBeNull();
    expect(resolveProductSlug(holder({ currentSlug: null, current: false }))).toBeNull();
  });

  it("une adresse inconnue, ou d'un produit qui n'est pas en ligne : rien", () => {
    expect(resolveProductSlug(null)).toBeNull();
    for (const status of ["draft", "archived", "deleted"] as const) {
      expect(resolveProductSlug(holder({ status }))).toBeNull();
      expect(resolveProductSlug(holder({ status, current: false }))).toBeNull();
    }
  });
});
