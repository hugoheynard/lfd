import type { FolieShopLocalizedText } from "./catalogue-text.js";

/**
 * **Le budget d'achat des saisons** de la Folie Shop, tel que les routes
 * `/folie-shop/admin/purchasing/season-budgets/…` le rendent
 * (`documentation/folie-shop/plan-stock.md`, § 10.3 bis), sous
 * `folie_shop_stock_value`. En centimes d'euro ; un montant sans taux de plan
 * reste dans l'unité mineure de sa devise.
 */

/** `categoryId` à `null` : « sans catégorie ». */
export interface FolieShopSeasonBudgetLineView {
  readonly categoryId: string | null;
  readonly categoryName: FolieShopLocalizedText | null;
  /** `null` : aucun budget n'est posé. */
  readonly budgetCents: number | null;
  readonly engagedCents: number;
  readonly receivedCents: number;
  /** Négatif en dépassement ; `null` sans budget. */
  readonly remainingCents: number | null;
  /** Les devises sans taux de plan : l'engagé et le reste ne les comptent pas. */
  readonly missingRates: readonly string[];
}

/** `GET …/season-budgets/:seasonId`. */
export interface FolieShopSeasonBudgetView {
  readonly seasonId: string;
  readonly code: string;
  /** Combien d'unités de la devise valent un euro : « 1.0832 ». */
  readonly rates: readonly { readonly currencyCode: string; readonly perEuro: string }[];
  /** Par nom, « sans catégorie » à la fin. */
  readonly categories: readonly FolieShopSeasonBudgetLineView[];
  readonly totals: {
    readonly budgetCents: number;
    readonly engagedCents: number;
    readonly receivedCents: number;
    /** Sur les seules catégories qui ont un budget. */
    readonly remainingCents: number;
    readonly missingRates: readonly string[];
  };
}

/** `PUT …/season-budgets/:seasonId/categories/:categoryId` ; `null` retire le budget. */
export interface SetFolieShopSeasonBudgetPayload {
  readonly budgetCents: number | null;
}

/** `PUT …/season-budgets/:seasonId/rates/:currencyCode` ; `null` retire le taux. */
export interface SetFolieShopPlanRatePayload {
  readonly perEuro: string | null;
}

/** Un montant qu'on ne sait pas convertir, en unité mineure de sa devise. */
export interface FolieShopUncountedAmount {
  readonly currencyCode: string;
  readonly amountMinor: number;
}

/** Ce qu'une commande fait au budget d'une catégorie ; l'engagé et le reçu sont sans elle. */
export interface FolieShopOrderBudgetLineView {
  readonly categoryId: string | null;
  readonly categoryName: FolieShopLocalizedText | null;
  readonly budgetCents: number | null;
  readonly engagedCents: number;
  readonly receivedCents: number;
  readonly uncounted: readonly FolieShopUncountedAmount[];
  readonly orderCents: number;
  readonly verdict: "within" | "exceeded" | "unknown" | "no_budget";
  /** Zéro si elle tient ; `null` si on ne peut pas le dire. */
  readonly overrunCents: number | null;
}

/** Ce qui a été accepté pour une catégorie, figé ce jour-là. */
export interface FolieShopAcceptedOverrunView {
  readonly categoryId: string;
  readonly categoryName: FolieShopLocalizedText | null;
  readonly budgetCents: number;
  readonly engagedCents: number;
  readonly receivedCents: number;
  readonly orderCents: number;
  readonly overrunCents: number | null;
  readonly uncounted: readonly FolieShopUncountedAmount[];
}

/** `GET …/season-budgets/orders/:orderId`. */
export interface FolieShopOrderBudgetView {
  readonly orderId: string;
  readonly reference: string;
  /** `null` : la commande ne sert aucune saison, rien ne la compare. */
  readonly season: { readonly id: string; readonly code: string } | null;
  /** Les lignes sans prix : elles manquent à tous les montants. */
  readonly unpricedLines: number;
  readonly categories: readonly FolieShopOrderBudgetLineView[];
  /** C'est un brouillon qui demande un accord, et aucun ne le couvre. */
  readonly acceptanceNeeded: boolean;
  /** Le dernier accord donné ; `null` : aucun. */
  readonly acceptance: {
    readonly acceptedAt: string;
    /** Couvre-t-il encore le brouillon ? `null` une fois la commande passée ou annulée. */
    readonly covers: boolean | null;
    readonly categories: readonly FolieShopAcceptedOverrunView[];
  } | null;
}

/**
 * `POST …/season-budgets/orders/:orderId/accept`, sous la clé d'intention : ce
 * que l'écran montrait. Un accord ne vaut que pour ce qu'on a lu.
 */
export interface AcceptFolieShopOrderBudgetPayload {
  readonly seen: readonly {
    readonly categoryId: string;
    /** Le budget affiché : plus bas depuis, l'accord est refusé. */
    readonly budgetCents: number;
    readonly overrunCents: number | null;
    /** L'engagé, le reçu et la commande, additionnés tels qu'affichés. */
    readonly countedCents: number;
    readonly uncounted: readonly FolieShopUncountedAmount[];
  }[];
}
