import { z } from "zod";

import { type RevenueGrain, type RevenuePeriodKey } from "./revenue-report.js";

/**
 * ── Le CA PRO par MODE DE PAIEMENT ──────────────────────────────────────────
 *
 * - `GET /admin/growth/revenue/payment-modes?period=…[&month=AAAA-MM]` →
 *   `RevenuePaymentModesView`, les paramètres du rapport ;
 * - `GET /admin/growth/revenue/payment-modes/trend?grain=week|month` →
 *   `RevenuePaymentModesTrendView`, 8 semaines ou 12 mois.
 *
 * Les commandes des sociétés seulement : un particulier règle toujours en
 * ligne. Sous `b2b_growth:read`
 * (`documentation/commandes/le-chiffre-d-affaires.md`).
 */

/**
 * La carte à la commande, puis les trois façons de régler un paiement au
 * compte. `unconfirmed` : au compte, mais personne n'a dit comment ce client
 * règle, ni choix ni mandat signé. L'ordre d'affichage, le même partout.
 */
export const REVENUE_PAYMENT_MODES = [
  "sepa_debit",
  "bank_transfer",
  "card",
  "card_link",
  "unconfirmed",
] as const;
export type RevenuePaymentMode = (typeof REVENUE_PAYMENT_MODES)[number];

export interface RevenuePaymentModeShare {
  readonly mode: RevenuePaymentMode;
  /**
   * Les comptes dont c'est le mode **principal** : celui qui porte le plus de
   * leur CA sur la période. Un compte n'est compté qu'une fois.
   */
  readonly accounts: number;
  /** Le CA HT des commandes réglées ainsi, quel que soit le mode principal du compte. */
  readonly revenueHtCents: number;
}

/** Une période : ses parts, un mode sans vente compris, et leurs sommes. */
export interface RevenuePaymentModePeriod {
  readonly from: string;
  readonly to: string;
  readonly accounts: number;
  readonly revenueHtCents: number;
  readonly shares: readonly RevenuePaymentModeShare[];
}

export interface RevenuePaymentModesView {
  readonly period: RevenuePeriodKey;
  readonly current: RevenuePaymentModePeriod;
  readonly previous: RevenuePaymentModePeriod;
}

/** Pas de jour : quelques commandes par jour ne font pas une répartition. */
export const REVENUE_PAYMENT_MODE_GRAINS = [
  "week",
  "month",
] as const satisfies readonly RevenueGrain[];
export type RevenuePaymentModeGrain = (typeof REVENUE_PAYMENT_MODE_GRAINS)[number];
export const DEFAULT_REVENUE_PAYMENT_MODE_GRAIN: RevenuePaymentModeGrain = "month";

export const revenuePaymentModesTrendQuerySchema = z.strictObject({
  grain: z.enum(REVENUE_PAYMENT_MODE_GRAINS, "pas attendu : semaine ou mois").optional(),
});
export type RevenuePaymentModesTrendQuery = z.infer<typeof revenuePaymentModesTrendQuerySchema>;

export interface RevenuePaymentModesTrendView {
  readonly grain: RevenuePaymentModeGrain;
  /** De la plus ancienne à celle en cours. */
  readonly bars: readonly RevenuePaymentModePeriod[];
}
