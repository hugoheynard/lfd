import type { FolieShopArticleLabelView } from "./article-label.js";

/**
 * Les kits de la Folie Shop (`documentation/folie-shop/plan-stock.md`, § 7.5) :
 * leurs recettes, et les kits qu'on assemble ou désassemble. Des pièces sous
 * `folie_shop_stock` ; ce qu'elles valent est à part, sous
 * `folie_shop_stock_value`.
 */

/** `assembled` : le kit a un stock réel. `virtual` : son disponible se calcule. */
export type FolieShopKitMode = "assembled" | "virtual";

export type FolieShopKitRecipeStatus = "active" | "archived";

/** Des pièces d'un composant. */
export interface FolieShopKitComponentView {
  readonly sku: string;
  readonly quantity: number;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/stock/kit-recipes?status=` et `GET …/stock/kit-recipes/:id`. Une recette ne change jamais. */
export interface FolieShopKitRecipeView {
  readonly id: string;
  readonly kitSku: string;
  readonly mode: FolieShopKitMode;
  readonly status: FolieShopKitRecipeStatus;
  /** Ce qu'il faut pour UN kit. */
  readonly components: readonly FolieShopKitComponentView[];
  readonly declaredAt: string;
  readonly archivedAt: string | null;
  readonly article: FolieShopArticleLabelView | null;
}

/** `POST …/stock/kit-recipes`, sous la clé d'intention : de 1 à 50 composants. */
export interface DeclareFolieShopKitRecipePayload {
  readonly kitSku: string;
  readonly mode: FolieShopKitMode;
  readonly components: readonly { readonly sku: string; readonly quantity: number }[];
}

export type FolieShopKitOperation = "assemble" | "disassemble";

/** `GET …/stock/kit-orders` (les 200 derniers) et `GET …/stock/kit-orders/:id`. */
export interface FolieShopKitOrderView {
  readonly id: string;
  /** « KIT-2026-0001 ». */
  readonly reference: string;
  readonly operation: FolieShopKitOperation;
  readonly recipeId: string;
  readonly kitSku: string;
  /** Combien de kits. */
  readonly quantity: number;
  readonly location: { readonly id: string; readonly name: string };
  readonly binId: string;
  readonly binCode: string;
  /** Les pièces de chaque composant, pour tous les kits. */
  readonly lines: readonly FolieShopKitComponentView[];
  readonly performedBy: string;
  readonly performedAt: string;
  readonly article: FolieShopArticleLabelView | null;
}

/** `POST …/stock/kit-orders/assemble` et `…/disassemble`, sous la clé d'intention. */
export interface FolieShopKitOrderPayload {
  readonly recipeId: string;
  /** Un entrepôt. */
  readonly locationId: string;
  readonly binId: string;
  readonly quantity: number;
}

/** `GET …/stock-value/kit-orders/:id`, en millicentimes écrits en texte. */
export interface FolieShopKitOrderValueView extends Omit<FolieShopKitOrderView, "lines"> {
  /** Ce que valent les kits : la somme des lignes. */
  readonly valueMillicents: string;
  readonly lines: readonly (FolieShopKitComponentView & { readonly valueMillicents: string })[];
}
