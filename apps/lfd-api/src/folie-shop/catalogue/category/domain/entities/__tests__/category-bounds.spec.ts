import { InvalidParcelError } from "../../../../shared/domain/shared-errors.js";
import { Parcel } from "../../../../shared/domain/parcel.js";
import { InvalidCategoryRankError } from "../../errors/category-errors.js";
import type { CategoryView } from "../../ports/category.reader.js";
import { buildCategoryTree } from "../../services/category-tree.js";
import { category } from "./category-fixtures.js";

/**
 * Régressions : un rang, un poids ou une dimension au-delà d'une colonne
 * `INTEGER` passaient le domaine et échouaient en 500 à l'écriture ; et le menu,
 * à rang et nom égaux, suivait l'ordre de lecture de la base.
 */

const INT4_MAX = 2_147_483_647;

describe("rang et colis au-delà de la colonne `Int` (32 bits)", () => {
  // `folie_shop.category.rank` est un `Int` Postgres : 2^31 passe l'agrégat puis
  // fait échouer l'écriture en 500, au lieu d'un refus nommé en 400.
  it("refuse un rang que la colonne ne tient pas", () => {
    expect(() => category().setRank(INT4_MAX + 1)).toThrow(InvalidCategoryRankError);
  });

  it("refuse un poids que la colonne ne tient pas", () => {
    expect(() =>
      Parcel.of({ lengthMm: 1, widthMm: 1, heightMm: 1, weightGrams: INT4_MAX + 1 }),
    ).toThrow(InvalidParcelError);
  });

  it("refuse une dimension que la colonne ne tient pas", () => {
    expect(() =>
      Parcel.of({ lengthMm: INT4_MAX + 1, widthMm: 1, heightMm: 1, weightGrams: 1 }),
    ).toThrow(InvalidParcelError);
  });
});

function view(id: string): CategoryView {
  return {
    id,
    name: { fr: "Mugs" },
    parentId: null,
    slug: id,
    formerSlugs: [],
    rank: 0,
    template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
    seo: { title: null, description: null },
    status: "active",
  };
}

describe("l'ordre du menu à rang et nom égaux", () => {
  // `rank` n'est pas unique et deux catégories peuvent porter le même nom : sans
  // départage final, le menu suit l'ordre où la base les a rendues, qui varie
  // d'un appel à l'autre (`findMany` sans `orderBy`).
  it("rend le même ordre quel que soit l'ordre de lecture", () => {
    const forward = buildCategoryTree([view("a"), view("b"), view("c")]).map((n) => n.id);
    const backward = buildCategoryTree([view("c"), view("b"), view("a")]).map((n) => n.id);

    expect(backward).toEqual(forward);
  });
});
