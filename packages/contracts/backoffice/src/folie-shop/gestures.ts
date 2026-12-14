import type { FolieShopLocalizedInput } from "./catalogue-text.js";
import type { FolieShopCategoryTemplate } from "./category.js";

/**
 * Les réponses et les corps des gestes du référentiel de la Folie Shop
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.1 à § 5.4) : ce qui passe
 * sur le fil est typé par le contrat, dans les deux sens.
 */

/** La réponse d'une déclaration : l'identifiant de ce qui vient de naître. */
export interface FolieShopCreatedView {
  readonly id: string;
}

/** `PATCH …/:id/name` — une grille, une couleur, une catégorie, un produit. */
export interface RenameFolieShopPayload {
  readonly name: FolieShopLocalizedInput;
}

/** `PATCH …/:id/slug` : l'ancienne adresse reste dans l'historique et redirige. */
export interface ChangeFolieShopSlugPayload {
  readonly slug: string;
}

/** `POST /folie-shop/admin/colours`. */
export interface DeclareFolieShopColourPayload {
  readonly name: FolieShopLocalizedInput;
  readonly hex: string;
}

/** `PATCH /folie-shop/admin/colours/:id/hex`. */
export interface ChangeFolieShopColourHexPayload {
  readonly hex: string;
}

/** `PATCH /folie-shop/admin/size-charts/:id/sizes/order` : une permutation exacte. */
export interface ReorderFolieShopSizesPayload {
  readonly codes: readonly string[];
}

/** `PATCH /folie-shop/admin/categories/:id/template`. */
export interface ChangeFolieShopCategoryTemplatePayload {
  readonly template: FolieShopCategoryTemplate;
}

/** `PATCH /folie-shop/admin/categories/:id/parent` : `null` range à la racine. */
export interface MoveFolieShopCategoryPayload {
  readonly parentId: string | null;
}

/** `PATCH /folie-shop/admin/categories/:id/rank`. */
export interface SetFolieShopCategoryRankPayload {
  readonly rank: number;
}
