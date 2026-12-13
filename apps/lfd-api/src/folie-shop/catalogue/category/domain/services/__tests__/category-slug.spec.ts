import { CategorySlugTakenError } from "../../errors/category-errors.js";
import { assertCategorySlugFree, type CategorySlugHolder } from "../category-slug.js";

const holder = (over: Partial<CategorySlugHolder> = {}): CategorySlugHolder => ({
  categoryId: "other",
  name: "Mugs",
  status: "active",
  current: true,
  ...over,
});

describe("assertCategorySlugFree", () => {
  it("laisse passer une adresse libre, ou tenue par la catégorie elle-même", () => {
    expect(() => assertCategorySlugFree("mugs", null, "self")).not.toThrow();
    expect(() =>
      assertCategorySlugFree("mugs", holder({ categoryId: "self", current: false }), "self"),
    ).not.toThrow();
  });

  it("refuse l'adresse courante d'une autre catégorie", () => {
    expect(() => assertCategorySlugFree("mugs", holder(), "self")).toThrow(
      "L'adresse « mugs » est celle de la catégorie « Mugs ». Choisissez une autre adresse.",
    );
  });

  it("refuse l'ancienne adresse d'une autre catégorie", () => {
    expect(() => assertCategorySlugFree("mugs", holder({ current: false }), "self")).toThrow(
      /ancienne adresse de la catégorie « Mugs », qui redirige vers elle/u,
    );
  });

  it("refuse l'adresse d'une catégorie supprimée : elle n'est jamais reprise", () => {
    expect(() => assertCategorySlugFree("mugs", holder({ status: "deleted" }), "self")).toThrow(
      CategorySlugTakenError,
    );
    expect(() => assertCategorySlugFree("mugs", holder({ status: "deleted" }), "self")).toThrow(
      /jamais reprise/u,
    );
  });
});
