import { z } from "zod";

import {
  REVENUE_GRAINS,
  REVENUE_PERIODS,
  type RevenueGrain,
  type RevenuePeriodKey,
} from "./revenue-report.js";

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

/**
 * `GET /admin/growth/order-adoption/trend?grain=day|week|month` →
 * `OrderAdoptionTrendView` : la même mesure dans le temps, sur les barres du
 * chiffre d'affaires (31 jours, 8 semaines, 12 mois).
 */
export const orderAdoptionTrendQuerySchema = z.strictObject({
  grain: z.enum(REVENUE_GRAINS, "pas attendu : jour, semaine ou mois").optional(),
});
export type OrderAdoptionTrendQuery = z.infer<typeof orderAdoptionTrendQuerySchema>;

/** Un jour, une semaine ou un mois ; le dernier s'arrête aujourd'hui. */
export interface AdoptionTrendPoint {
  /** Bornes `AAAA-MM-JJ` comprises. */
  readonly from: string;
  readonly to: string;
  readonly inAdvance: AdoptionCounts;
  readonly immediatePickup: AdoptionCounts;
}

/** Un client dont l'équipe passe des commandes. */
export interface AdoptionAccount {
  readonly clientKey: string;
  /** `null` pour un particulier : il n'a pas de fiche société. */
  readonly companyId: string | null;
  readonly name: string;
  /** Ses commandes de cet horizon, quel que soit qui les a passées. */
  readonly orders: number;
  readonly teamOrders: number;
}

export interface OrderAdoptionTrendView {
  readonly grain: RevenueGrain;
  /** Du plus ancien à celui en cours ; un pas sans commande vaut zéro. */
  readonly points: readonly AdoptionTrendPoint[];
  /** Sur toute la durée affichée, du plus concerné au moins concerné. */
  readonly accounts: {
    readonly inAdvance: readonly AdoptionAccount[];
    readonly immediatePickup: readonly AdoptionAccount[];
  };
}
