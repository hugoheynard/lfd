import { z } from "zod";

import { REVENUE_PERIODS, type RevenuePeriodKey } from "./revenue-report.js";

/**
 * ── L'ADOPTION DE LA MARKETPLACE ───────────────────────────────────────────
 *
 * `GET /admin/growth/order-adoption?period=month|30|90|365` →
 * `OrderAdoptionView`, sous `b2b_growth:read`
 * (`documentation/commandes/adoption-marketplace.md`).
 *
 * Des commandes, jamais des montants ; jours de **passation** à Paris.
 */
export const orderAdoptionQuerySchema = z.strictObject({
  period: z
    .enum(REVENUE_PERIODS, "période attendue : le mois en cours, 30, 90 ou 365 jours")
    .optional(),
});
export type OrderAdoptionQuery = z.infer<typeof orderAdoptionQuerySchema>;

/**
 * Pour quand la commande était demandée, le jour où elle a été passée.
 *
 * - `in_advance` : pour le lendemain ou après ;
 * - `same_day` : pour le jour même, hors du raccourci du comptoir ;
 * - `immediate_pickup` : le « Retrait immédiat », que seule l'équipe saisit.
 */
export const ADOPTION_HORIZONS = ["in_advance", "same_day", "immediate_pickup"] as const;
export type AdoptionHorizon = (typeof ADOPTION_HORIZONS)[number];

/** Qui a passé les commandes : les trois compteurs redonnent `orders`. */
export interface AdoptionCounts {
  readonly orders: number;
  /** Saisies par l'équipe pour le client. */
  readonly teamOrders: number;
  /** Passées par le client lui-même. */
  readonly clientOrders: number;
  /** Nées seules d'un panier récurrent ou planifié. */
  readonly automaticOrders: number;
}

export interface AdoptionShare {
  readonly key: AdoptionHorizon;
  readonly current: AdoptionCounts;
  readonly previous: AdoptionCounts;
}

export interface OrderAdoptionView {
  readonly period: RevenuePeriodKey;
  /** Bornes `AAAA-MM-JJ` comprises. */
  readonly current: { readonly from: string; readonly to: string };
  readonly previous: { readonly from: string; readonly to: string };
  /** Toujours les trois horizons, dans l'ordre d'`ADOPTION_HORIZONS`. */
  readonly byHorizon: readonly AdoptionShare[];
}
