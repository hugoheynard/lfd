import type { CategoryParent } from "../../ports/category-lineage.js";
import type { CategoryTemplateInput } from "../../value-objects/category-template.js";
import { Category } from "../category.js";

/** Le gabarit d'un textile : taille, couleur, composition, et un t-shirt plié. */
export const TEXTILE: CategoryTemplateInput = {
  requiredAxes: ["size", "colour"],
  requiresComposition: true,
  defaultParcel: { lengthMm: 300, widthMm: 250, heightMm: 20, weightGrams: 180 },
};

/** Le gabarit d'un goodie : rien d'exigé. */
export const GOODIE: CategoryTemplateInput = {
  requiredAxes: [],
  requiresComposition: false,
  defaultParcel: null,
};

/** Un parent vu par la lecture de l'arbre. */
export function parent(
  id: string,
  ancestorIds: readonly string[] = [],
  status: CategoryParent["status"] = "active",
): CategoryParent {
  return { id, name: `Catégorie ${id}`, status, ancestorIds };
}

/** Une catégorie déclarée par le domaine. */
export function category(
  id = "cat-tees",
  under: CategoryParent | null = null,
  slug = `slug-${id}`,
): Category {
  return Category.declare({
    id,
    name: { fr: "T-shirts", en: "T-shirts" },
    parent: under,
    slug,
    template: TEXTILE,
  });
}
