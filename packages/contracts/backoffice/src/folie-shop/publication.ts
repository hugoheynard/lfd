import type { FolieShopVariantAxis } from "./category.js";
import type { FolieShopProductStatus } from "./product.js";

/**
 * Les manques qui empêchent la mise en ligne d'un produit de la Folie Shop
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.6), tels que
 * `GET /folie-shop/admin/products/:id/publication-gaps` et la fiche du produit
 * les rendent. Chacun porte sa phrase française, lisible sans le code.
 */

/** Un manque qui vise le produit entier. */
export interface FolieShopProductGap {
  readonly kind: "no_active_variant" | "composition_missing" | "no_image" | "slug_missing";
  readonly message: string;
}

/** Un axe que le gabarit exige et que le produit ne déclare pas. */
export interface FolieShopAxisGap {
  readonly kind: "axis_not_declared";
  readonly axis: FolieShopVariantAxis;
  readonly message: string;
}

/** Des déclinaisons en vente à qui il manque un prix ou un poids, citées par leur SKU. */
export interface FolieShopVariantsGap {
  readonly kind: "variants_without_price" | "variants_without_weight";
  readonly skus: readonly string[];
  readonly message: string;
}

/** Des déclinaisons en vente sans valeur pour un axe déclaré. */
export interface FolieShopAxisValueGap {
  readonly kind: "variants_missing_axis_value";
  readonly axis: FolieShopVariantAxis;
  readonly skus: readonly string[];
  readonly message: string;
}

/** Des couleurs en vente sans image. */
export interface FolieShopColourImagesGap {
  readonly kind: "colours_without_image";
  readonly colours: readonly { readonly id: string; readonly name: string }[];
  readonly message: string;
}

export type FolieShopPublicationGap =
  | FolieShopProductGap
  | FolieShopAxisGap
  | FolieShopVariantsGap
  | FolieShopAxisValueGap
  | FolieShopColourImagesGap;

/** `GET …/publication-gaps` : l'état du produit et ses manques ; vide : publiable. */
export interface FolieShopPublicationGapsView {
  readonly status: FolieShopProductStatus;
  readonly gaps: readonly FolieShopPublicationGap[];
}
