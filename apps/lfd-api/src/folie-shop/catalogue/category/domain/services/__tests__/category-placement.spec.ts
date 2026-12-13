import { CategoryCycleError, ParentCategoryNotActiveError } from "../../errors/category-errors.js";
import type { CategoryParent } from "../../ports/category-lineage.js";
import { assertNoCycle, assertParentActive } from "../category-placement.js";

const SELF = { id: "a", name: "Textile" };

function parent(
  id: string,
  ancestorIds: readonly string[] = [],
  status: CategoryParent["status"] = "active",
): CategoryParent {
  return { id, name: `Catégorie ${id}`, status, ancestorIds };
}

describe("assertNoCycle", () => {
  it("laisse passer un parent qui n'a rien de commun avec la catégorie", () => {
    expect(() => assertNoCycle(SELF, parent("z", ["y", "root"]))).not.toThrow();
    expect(() => assertNoCycle(SELF, parent("root"))).not.toThrow();
  });

  it("refuse soi-même, sans nommer de parent dans le message", () => {
    expect(() => assertNoCycle(SELF, parent("a"))).toThrow(CategoryCycleError);
    expect(() => assertNoCycle(SELF, parent("a"))).toThrow(/elle-même/u);
  });

  // L'enfant direct : `a` figure en tête des ancêtres du parent.
  it("refuse un enfant direct, et un descendant à n'importe quelle profondeur", () => {
    expect(() => assertNoCycle(SELF, parent("b", ["a"]))).toThrow(/l'une de ses sous-catégories/u);
    expect(() => assertNoCycle(SELF, parent("e", ["d", "c", "b", "a", "root"]))).toThrow(
      CategoryCycleError,
    );
  });

  // L'identifiant se compare en entier : « a » n'est pas dans « ab », ni « ba ».
  it("ne confond pas deux identifiants dont l'un contient l'autre", () => {
    expect(() => assertNoCycle(SELF, parent("ab", ["ba", "aa"]))).not.toThrow();
  });
});

describe("assertParentActive", () => {
  it("accepte un parent en service", () => {
    expect(() => assertParentActive(parent("p"))).not.toThrow();
  });

  it.each(["archived", "deleted"] as const)("refuse un parent %s en le nommant", (status) => {
    expect(() => assertParentActive(parent("p", [], status))).toThrow(ParentCategoryNotActiveError);
    expect(() => assertParentActive(parent("p", [], status))).toThrow(/Catégorie p/u);
  });
});
