import type { FolieShopArticleLabelView } from "./article-label.js";

/**
 * Le réassort des points de vente de la Folie Shop
 * (`documentation/folie-shop/plan-stock.md`, § 10.1), sous le droit
 * `folie_shop_stock` : des pièces, aucun montant.
 */

/** `GET …/stock/replenishment-rules?locationId=` : un seuil en vigueur. */
export interface FolieShopReplenishmentRuleView {
  readonly locationId: string;
  readonly sku: string;
  readonly minimum: number;
  readonly target: number;
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: FolieShopArticleLabelView | null;
}

/** `PUT …/stock/replenishment-rules` : 200 articles au plus ; les autres gardent leur seuil. */
export interface SetFolieShopReplenishmentRulesPayload {
  readonly locationId: string;
  readonly lines: readonly {
    readonly sku: string;
    readonly minimum: number;
    readonly target: number;
  }[];
}

/** `PUT …/stock/replenishment-rules/product` : chaque déclinaison active du produit. */
export interface SetFolieShopProductReplenishmentPayload {
  readonly locationId: string;
  readonly productId: string;
  readonly minimum: number;
  readonly target: number;
}

/** `POST …/stock/replenishment-rules/withdraw` : 200 articles au plus. */
export interface WithdrawFolieShopReplenishmentRulesPayload {
  readonly locationId: string;
  readonly skus: readonly string[];
}

export interface FolieShopReplenishmentEndView {
  readonly id: string;
  readonly name: string;
}

export interface FolieShopReplenishmentLineView {
  readonly sku: string;
  /** Ce qu'on propose d'envoyer. */
  readonly quantity: number;
  readonly minimum: number;
  readonly target: number;
  readonly available: number;
  /** Expédié, pas encore réceptionné. */
  readonly incoming: number;
  /** Déjà dans un transfert en brouillon ou préparé. */
  readonly drafted: number;
  readonly article: FolieShopArticleLabelView | null;
}

/** `allocation` : de l'entrepôt à l'en-ligne qu'il héberge, rien ne voyage. */
export interface FolieShopReplenishmentRouteView {
  readonly kind: "transfer" | "allocation";
  readonly origin: FolieShopReplenishmentEndView;
  readonly destination: FolieShopReplenishmentEndView;
  readonly lines: readonly FolieShopReplenishmentLineView[];
}

/** Ce qu'aucun entrepôt ne peut remonter jusqu'à la cible. */
export interface FolieShopUnmetNeedView {
  readonly location: FolieShopReplenishmentEndView;
  readonly sku: string;
  readonly missing: number;
  readonly article: FolieShopArticleLabelView | null;
}

/** `GET …/stock/replenishment-proposals`, recalculé à chaque lecture. */
export interface FolieShopReplenishmentProposalView {
  readonly routes: readonly FolieShopReplenishmentRouteView[];
  readonly unmet: readonly FolieShopUnmetNeedView[];
  /** D'autres articles attendent au-delà de ceux-ci. */
  readonly truncated: boolean;
}

/** `POST …/stock/replenishment-proposals/draft` : les quantités se recalculent au serveur. */
export interface DraftFolieShopReplenishmentPayload {
  readonly originLocationId: string;
  readonly destinationLocationId: string;
}
