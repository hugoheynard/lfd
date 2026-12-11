import { z } from "zod";

/**
 * ── Le CHIFFRE D'AFFAIRES de La Folie Coffee ────────────────────────────────
 *
 * `GET /admin/growth/revenue?period=month|30|90|365` → `RevenueReportView`,
 * sous `b2b_growth:read`. La première vue de l'espace Analytics
 * (`documentation/commandes/le-chiffre-d-affaires.md`).
 *
 * Montants en centimes, jours de **passation** à Paris. La période finit
 * aujourd'hui, jour en cours compris ; elle se compare à la précédente.
 */

/** Le mois en cours, ou une fenêtre glissante en jours. */
export const REVENUE_PERIODS = ["month", "30", "90", "365"] as const;
export type RevenuePeriodKey = (typeof REVENUE_PERIODS)[number];
export const DEFAULT_REVENUE_PERIOD: RevenuePeriodKey = "month";

export const revenueReportQuerySchema = z.strictObject({
  period: z
    .enum(REVENUE_PERIODS, "période attendue : le mois en cours, 30, 90 ou 365 jours")
    .optional(),
});
export type RevenueReportQuery = z.infer<typeof revenueReportQuerySchema>;

export interface RevenueTotals {
  readonly orders: number;
  /** HT total, port et pénalité compris : TTC − TVA. */
  readonly revenueHtCents: number;
  readonly revenueTtcCents: number;
  /** Marchandises HT par commande, sans port ni pénalité ; `null` sans commande. */
  readonly averageBasketHtCents: number | null;
}

/** Une période : ses bornes `AAAA-MM-JJ` comprises, ses totaux, et son HT jour par jour. */
export interface RevenuePeriodView extends RevenueTotals {
  readonly from: string;
  readonly to: string;
  readonly days: readonly { readonly day: string; readonly revenueHtCents: number }[];
}

/** `unknown` : les commandes d'avant la distinction pro / particulier. */
export type RevenueClientele = "pro" | "public" | "unknown";
export type RevenueFulfillment = "pickup" | "delivery";

/** Une part du CA de la période, et la même sur la précédente. */
export interface RevenueShare<Key extends string> {
  readonly key: Key;
  readonly orders: number;
  readonly revenueHtCents: number;
  readonly previousRevenueHtCents: number;
}

export interface RevenueClient {
  /** `company:<id>` ou `person:<id>` — une clé de ligne, pas une adresse. */
  readonly clientKey: string;
  readonly kind: "company" | "person";
  /** L'identifiant de la société, pour ouvrir sa fiche ; `null` pour un particulier. */
  readonly companyId: string | null;
  readonly name: string;
  readonly orders: number;
  readonly revenueHtCents: number;
}

export interface RevenueReportView {
  readonly period: RevenuePeriodKey;
  readonly current: RevenuePeriodView;
  readonly previous: RevenuePeriodView;
  readonly byClientele: readonly RevenueShare<RevenueClientele>[];
  readonly byFulfillment: readonly RevenueShare<RevenueFulfillment>[];
  /** Les dix premiers clients de la période, par HT décroissant. */
  readonly topClients: readonly RevenueClient[];
}

/**
 * `GET /admin/growth/revenue/bars?grain=day|week|month` → `RevenueBarsView` :
 * les 31 derniers jours, 8 dernières semaines (du lundi) ou 12 derniers mois,
 * la période en cours comprise.
 */
export const REVENUE_GRAINS = ["day", "week", "month"] as const;
export type RevenueGrain = (typeof REVENUE_GRAINS)[number];
export const REVENUE_BAR_COUNTS: Readonly<Record<RevenueGrain, number>> = {
  day: 31,
  week: 8,
  month: 12,
};
export const DEFAULT_REVENUE_GRAIN: RevenueGrain = "day";

export const revenueBarsQuerySchema = z.strictObject({
  grain: z.enum(REVENUE_GRAINS, "pas attendu : jour, semaine ou mois").optional(),
});
export type RevenueBarsQuery = z.infer<typeof revenueBarsQuerySchema>;

/** Une barre : le CA HT, et sa répartition par clientèle, dont la somme le redonne. */
export interface RevenueBar {
  /** Premier jour de la barre, `AAAA-MM-JJ`. */
  readonly from: string;
  /** Dernier jour compté : aujourd'hui pour la barre en cours. */
  readonly to: string;
  readonly orders: number;
  readonly revenueHtCents: number;
  readonly byClienteleHtCents: Readonly<Record<RevenueClientele, number>>;
}

export interface RevenueBarsView {
  readonly grain: RevenueGrain;
  /** De la plus ancienne à celle en cours. */
  readonly bars: readonly RevenueBar[];
}
