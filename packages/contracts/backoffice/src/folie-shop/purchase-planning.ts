import type { FolieShopArticleLabelView } from "./article-label.js";
import type { FolieShopListedStatus, FolieShopLocalizedText } from "./catalogue-text.js";

/**
 * **Acheter par saison et selon ce qui se vend** : les saisons, leur plan de
 * ventes, les prévisions, les propositions de commande et leurs réglages, tels
 * que les routes `/folie-shop/admin/purchasing/…` les rendent
 * (`documentation/folie-shop/plan-stock.md`, § 10.3, § 10.3 bis). Sous
 * `folie_shop_purchasing` : des pièces, aucun montant. Le budget est dans
 * `season-budget.ts`, sous un autre droit. Les jours sont de Paris,
 * `AAAA-MM-JJ`.
 */

/** Le corps de `POST …/seasons` et de `PATCH …/seasons/:id`. */
export interface FolieShopSeasonDetails {
  /** `PE27`. */
  readonly code: string;
  readonly buyingFrom: string;
  readonly buyingTo: string;
  readonly salesFrom: string;
  readonly salesTo: string;
}

/** `GET …/seasons?status=` : la vente la plus tardive d'abord. */
export interface FolieShopSeasonSummaryView extends FolieShopSeasonDetails {
  readonly id: string;
  readonly status: FolieShopListedStatus;
  readonly productCount: number;
}

/** `PUT …/seasons/:id/products/:productId`. */
export interface SetFolieShopSeasonProductPayload {
  /** Permanent : il se réassort à sa vitesse de vente, pas par le plan. */
  readonly carryOver: boolean;
  /** Les pièces à vendre sur la saison ; `null` : pas encore visées. */
  readonly targetPieces: number | null;
  /** Les produits dont la vente sert de première estimation ; vide : aucun. */
  readonly referenceProductIds: readonly string[];
}

export interface FolieShopSeasonProductView extends SetFolieShopSeasonProductPayload {
  readonly productId: string;
  /** `null` : supprimé du catalogue depuis. */
  readonly productName: FolieShopLocalizedText | null;
  readonly categoryId: string | null;
}

/** `GET …/seasons/:id` : les produits par nom. */
export interface FolieShopSeasonView extends FolieShopSeasonDetails {
  readonly id: string;
  readonly status: FolieShopListedStatus;
  readonly products: readonly FolieShopSeasonProductView[];
}

/** La part d'une taille, relative aux autres : 1 / 2 / 2 / 1. */
export interface FolieShopSizeWeight {
  readonly sizeCode: string;
  readonly weight: number;
}

/** Ce que la société a et attend d'un article, chaque pièce comptée une fois. */
export interface FolieShopSupplyPosition {
  readonly available: number;
  /** Commandées, en conteneur ou en transfert. */
  readonly incoming: number;
  /** Dans un brouillon de commande fournisseur. */
  readonly drafted: number;
}

/** `need` : ce qu'il reste à acheter, brouillons non déduits ; zéro une fois la vente finie. */
export interface FolieShopSalesPlanLineView extends FolieShopSupplyPosition {
  readonly sku: string;
  readonly sizeCode: string | null;
  readonly planned: number;
  readonly sold: number;
  readonly need: number;
}

/** Ce qui empêche de répartir la quantité visée entre les tailles. */
export type FolieShopSalesPlanGap = "product" | "target" | "size_curve" | "variants";

export interface FolieShopPlannedProductView extends FolieShopSeasonProductView {
  readonly curve: {
    readonly source: "observed" | "entered";
    /** Les pièces vendues qui l'ont donnée ; `null` : elle est saisie. */
    readonly observedPieces: number | null;
    readonly weights: readonly FolieShopSizeWeight[];
  } | null;
  readonly sizesWithoutWeight: readonly string[];
  /** Ce que les produits de référence ont vendu aux mêmes dates, un an plus tôt. */
  readonly referenceEstimate: {
    readonly from: string;
    readonly to: string;
    /** En moyenne par produit de référence ; `null` : aucun n'a rien vendu. */
    readonly pieces: number | null;
  } | null;
  /** `null` : les lignes sont là. */
  readonly missing: FolieShopSalesPlanGap | null;
  readonly lines: readonly FolieShopSalesPlanLineView[];
}

/** `GET …/seasons/:id/sales-plan`. */
export interface FolieShopSalesPlanView {
  readonly seasonId: string;
  readonly code: string;
  readonly products: readonly FolieShopPlannedProductView[];
}

/** Le reçu et le vendu sont cumulés jusqu'à cette semaine comprise. */
export interface FolieShopSellThroughWeekView {
  readonly monday: string;
  /** `2026-W53`. */
  readonly label: string;
  /** Vendues cette semaine-là. */
  readonly sold: number;
  readonly soldToDate: number;
  readonly receivedToDate: number;
  /** Vendu ÷ reçu, en millièmes ; `null` : rien n'est reçu. Au-delà de 1000, on a vendu du stock d'avant. */
  readonly permille: number | null;
}

export interface FolieShopSellThroughFlow {
  readonly sold: number;
  readonly received: number;
  readonly permille: number | null;
  readonly weeks: readonly FolieShopSellThroughWeekView[];
}

/** Une taille, couleurs confondues ; `sizeCode` à `null` : le produit n'a pas d'axe taille. */
export interface FolieShopSizeSellThroughView extends FolieShopSellThroughFlow {
  readonly sizeCode: string | null;
}

export interface FolieShopProductSellThroughView extends FolieShopSellThroughFlow {
  readonly productId: string;
  readonly productName: FolieShopLocalizedText;
  readonly categoryId: string;
  readonly carryOver: boolean;
  readonly sizes: readonly FolieShopSizeSellThroughView[];
}

/** `GET …/seasons/:id/sell-through`. */
export interface FolieShopSellThroughView {
  readonly seasonId: string;
  readonly code: string;
  /** Le reçu compte depuis ce jour, le vendu depuis `salesFrom`. */
  readonly receivedFrom: string;
  readonly salesFrom: string;
  readonly salesTo: string;
  readonly products: readonly FolieShopProductSellThroughView[];
}

/** À quel point se fier à une vitesse, d'après les semaines observées ; `note` le dit en français. */
export interface FolieShopForecastReliability {
  readonly level: "none" | "weak" | "fair" | "good";
  readonly weeks: number;
  readonly note: string;
}

export type FolieShopVelocityWindow = 4 | 12 | 52;

/** `piecesPerWeek` à `null` : aucune semaine observée. Les semaines de rupture ne comptent pas. */
export interface FolieShopVelocityView {
  readonly window: FolieShopVelocityWindow;
  readonly weeks: number;
  readonly pieces: number;
  readonly piecesPerWeek: number | null;
}

export interface FolieShopLocationForecastView {
  readonly locationId: string;
  readonly locationName: string;
  readonly locationKind: "shop" | "online";
  readonly available: number;
  readonly velocities: readonly FolieShopVelocityView[];
  /** La fenêtre dont les prévisions se servent. */
  readonly referenceWindow: FolieShopVelocityWindow;
  /** Semaines de disponible à ce rythme, au dixième ; `null` : rien ne se vend, ou on ne le sait pas. */
  readonly coverageWeeks: number | null;
  readonly reliability: FolieShopForecastReliability;
}

export interface FolieShopArticleForecastView {
  readonly sku: string;
  readonly article: FolieShopArticleLabelView;
  readonly categoryId: string;
  /** Tous points de vente ; `null` : pas d'historique, donc pas de chiffre. */
  readonly piecesPerWeek: number | null;
  readonly reliability: FolieShopForecastReliability;
  /** `false` : moins d'un an de ventes dans la catégorie, la saison ne compte pas encore. */
  readonly seasonalityLearned: boolean;
  /** Vide : l'article n'a encore été à aucun point de vente. */
  readonly locations: readonly FolieShopLocationForecastView[];
}

/** `GET …/forecasts?categoryId=&offset=&limit=` : 200 lignes au plus par page. */
export interface FolieShopForecastsView {
  readonly today: string;
  /** Les articles en service de la sélection, cette page comprise. */
  readonly total: number;
  readonly truncated: boolean;
  readonly articles: readonly FolieShopArticleForecastView[];
}

/** D'où vient le besoin d'un article permanent. */
export interface FolieShopPermanentNeedBasis extends FolieShopSupplyPosition {
  readonly kind: "permanent";
  readonly piecesPerWeek: number;
  readonly observedWeeks: number;
  /** `null` : pas de fournisseur connu, le délai n'est pas compté. */
  readonly leadDays: number | null;
  readonly coverageWeeks: number;
  /** 1 : pas encore d'historique d'un an. */
  readonly seasonality: number;
  /** Ce qui se vendrait d'ici la fin de la couverture. */
  readonly demand: number;
}

/** D'où vient le besoin d'un article de saison : de son plan. */
export interface FolieShopSeasonNeedBasis extends FolieShopSupplyPosition {
  readonly kind: "season";
  readonly planned: number;
  readonly sold: number;
}

export interface FolieShopPurchaseProposalLineView {
  readonly sku: string;
  readonly article: FolieShopArticleLabelView | null;
  /** Zéro : il vient seulement avec un assortiment. */
  readonly need: number;
  readonly orderedPieces: number;
  /** Ce que les cartons ajoutent au besoin. */
  readonly roundingPieces: number;
  readonly basis: FolieShopPermanentNeedBasis | FolieShopSeasonNeedBasis | null;
  /** `null` : le besoin vient du plan, pas des ventes. */
  readonly reliability: FolieShopForecastReliability | null;
}

/** Une commande proposée ; `supplier` ou `warehouse` à `null` : à choisir. */
export interface FolieShopProposedOrderView {
  readonly supplier: {
    readonly id: string;
    readonly name: string;
    /** Fabrication et transport. */
    readonly leadDays: number;
  } | null;
  readonly warehouse: { readonly id: string; readonly name: string } | null;
  readonly packs: readonly {
    readonly packId: string;
    readonly reference: string;
    readonly packCount: number;
    readonly pieces: number;
  }[];
  /** À la pièce : aucun carton ne contient ces articles. */
  readonly loose: readonly { readonly sku: string; readonly pieces: number }[];
  readonly lines: readonly FolieShopPurchaseProposalLineView[];
}

/** Ce qui manque pour calculer le besoin d'un article permanent. */
export type FolieShopForecastGap = "history" | "coverage";

export interface FolieShopUndeterminedArticleView {
  readonly sku: string;
  readonly article: FolieShopArticleLabelView | null;
  readonly categoryId: string;
  readonly missing: readonly FolieShopForecastGap[];
}

/** Un produit de la saison dont le plan ne se répartit pas. */
export interface FolieShopUndeterminedProductView {
  readonly productId: string;
  readonly productName: FolieShopLocalizedText | null;
  readonly missing: FolieShopSalesPlanGap;
}

/** `GET …/proposals?seasonId=` : recalculées à chaque lecture. */
export interface FolieShopPurchaseProposalView {
  /** `null` : les permanents, à leur vitesse de vente. */
  readonly seasonId: string | null;
  readonly orders: readonly FolieShopProposedOrderView[];
  readonly undeterminedArticles: readonly FolieShopUndeterminedArticleView[];
  readonly undeterminedProducts: readonly FolieShopUndeterminedProductView[];
  readonly truncated: boolean;
}

/** `POST …/proposals/draft` : 200 articles au plus ; les quantités se recalculent. */
export interface DraftFolieShopPurchaseProposalPayload {
  readonly seasonId: string | null;
  readonly supplierId: string;
  readonly warehouseId: string;
  readonly skus: readonly string[];
}

/** `GET …/planning-settings` : les catégories qui ont un réglage ; `null` : pas réglé. */
export interface FolieShopCategoryPlanningView {
  readonly categoryId: string;
  /** `null` : supprimée du catalogue depuis. */
  readonly categoryName: FolieShopLocalizedText | null;
  readonly coverageWeeks: number | null;
  readonly sizeCurve: readonly FolieShopSizeWeight[] | null;
}

/** `PUT …/planning-settings/categories/:categoryId/coverage`. */
export interface SetFolieShopPurchaseCoveragePayload {
  readonly weeks: number;
}

/** `PUT …/planning-settings/categories/:categoryId/size-curve`. */
export interface SetFolieShopSizeCurvePayload {
  readonly weights: readonly FolieShopSizeWeight[];
}
