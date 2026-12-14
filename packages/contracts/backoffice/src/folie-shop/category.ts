import type {
  FolieShopListedStatus,
  FolieShopLocalizedInput,
  FolieShopLocalizedText,
} from "./catalogue-text.js";

/**
 * Les catégories de la Folie Shop et leur gabarit, telles que les routes
 * `/folie-shop/admin/categories` les rendent et les reçoivent
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.3).
 */

/** Les axes sur lesquels un produit se décline, dans leur ordre canonique (§ 9.3). */
export const FOLIE_SHOP_VARIANT_AXES = ["size", "colour", "format"] as const;
export type FolieShopVariantAxis = (typeof FOLIE_SHOP_VARIANT_AXES)[number];

/** Le colis par défaut des déclinaisons de la catégorie : millimètres et grammes. */
export interface FolieShopParcel {
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly weightGrams: number;
}

/**
 * Le gabarit : ce que la catégorie exige d'un produit pour qu'il soit mis en
 * ligne, et son colis par défaut.
 *
 * `requiredAxes` est une liste de chaînes : l'API la rend telle qu'elle la
 * range, dans l'ordre canonique. Un axe hors de {@link FOLIE_SHOP_VARIANT_AXES}
 * est refusé à l'écriture par le domaine.
 */
export interface FolieShopCategoryTemplate {
  readonly requiredAxes: readonly string[];
  readonly requiresComposition: boolean;
  readonly defaultParcel: FolieShopParcel | null;
}

/** Une catégorie telle que l'écran d'administration la lit. */
export interface FolieShopCategoryView {
  readonly id: string;
  readonly name: FolieShopLocalizedText;
  readonly parentId: string | null;
  readonly slug: string;
  /** Les anciennes adresses, qui redirigent vers la courante. */
  readonly formerSlugs: readonly string[];
  readonly rank: number;
  readonly template: FolieShopCategoryTemplate;
  readonly seo: {
    readonly title: FolieShopLocalizedText | null;
    readonly description: FolieShopLocalizedText | null;
  };
  readonly status: FolieShopListedStatus;
}

/** Un nœud de l'arbre : la catégorie et ses sous-catégories du même onglet, rangées. */
export interface FolieShopCategoryNode extends FolieShopCategoryView {
  readonly children: readonly FolieShopCategoryNode[];
}

/** `POST /folie-shop/admin/categories`, sous la clé d'intention du geste. */
export interface DeclareFolieShopCategoryPayload {
  readonly name: FolieShopLocalizedInput;
  readonly parentId: string | null;
  readonly slug: string;
  readonly template: FolieShopCategoryTemplate;
}

/** `PATCH …/:id/seo` : `null` efface le texte. */
export interface SetFolieShopCategorySeoPayload {
  readonly title: FolieShopLocalizedInput | null;
  readonly description: FolieShopLocalizedInput | null;
}
