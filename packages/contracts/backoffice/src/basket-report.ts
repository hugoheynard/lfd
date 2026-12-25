import { z } from "zod";

import {
  type RevenueGrain,
  revenueReportQuerySchema,
  type RevenuePeriodKey,
} from "./revenue-report.js";

/**
 * ── Le PANIER MOYEN de La Folie Coffee ──────────────────────────────────────
 *
 * `GET /admin/growth/revenue/basket` → `BasketReportView`, et
 * `GET /admin/growth/revenue/basket/trend` → `BasketTrendView`, sous
 * `b2b_growth:read` (`documentation/commandes/le-panier-moyen.md`).
 *
 * Le panier est celui de la page Chiffre d'affaires : les marchandises HT,
 * remises de commande déduites, sans livraison. Une remise de commande se
 * répartit sur ses articles au prorata de leur montant : les familles
 * additionnées redonnent donc le panier moyen, au centime.
 */

/** Les clientèles qu'on isole ; absente, toutes les commandes. */
export const BASKET_CLIENTELES = ["pro", "public"] as const;
export type BasketClientele = (typeof BASKET_CLIENTELES)[number];

/** Absente, toutes les commandes. Partagé avec les ventes par produit. */
export const clienteleFilter = z
  .enum(BASKET_CLIENTELES, "clientèle attendue : pro ou public")
  .optional();

export const basketReportQuerySchema = z
  .strictObject({ ...revenueReportQuerySchema.shape, clientele: clienteleFilter })
  .refine((query) => query.month === undefined || (query.period ?? "month") === "month", {
    message: "un mois ne se choisit qu’avec la période « mois »",
    path: ["month"],
  });
export type BasketReportQuery = z.infer<typeof basketReportQuerySchema>;

/** Un jour a trop peu de commandes pour un panier moyen : la semaine est le pas le plus fin. */
export const BASKET_GRAINS = ["week", "month"] as const satisfies readonly RevenueGrain[];
export type BasketGrain = (typeof BASKET_GRAINS)[number];
export const DEFAULT_BASKET_GRAIN: BasketGrain = "week";

export const basketTrendQuerySchema = z.strictObject({
  grain: z.enum(BASKET_GRAINS, "pas attendu : semaine ou mois").optional(),
  clientele: clienteleFilter,
});
export type BasketTrendQuery = z.infer<typeof basketTrendQuerySchema>;

/** Les tailles de panier, de la plus petite à la plus grande. */
export const BASKET_TIERS = ["under_20", "from_20", "from_50", "from_100"] as const;
export type BasketTier = (typeof BASKET_TIERS)[number];

/** Le premier montant HT de chaque taille, en centimes : 20 € tout rond est « 20 à 50 € ». */
export const BASKET_TIER_FLOORS_CENTS: Readonly<Record<BasketTier, number>> = {
  under_20: 0,
  from_20: 2_000,
  from_50: 5_000,
  from_100: 10_000,
};

/** Une famille du catalogue servi aujourd'hui ; `familyId` nul : « Hors catalogue ». */
export interface BasketFamily {
  readonly familyId: string | null;
  readonly name: string;
}

export interface BasketFigures {
  readonly orders: number;
  /** `null` sans commande. */
  readonly averageHtCents: number | null;
  /** Le panier du milieu : autant de commandes au-dessus qu'en dessous. */
  readonly medianHtCents: number | null;
}

/** Ce qu'une famille apporte au panier moyen d'une période, en centimes HT. */
export interface BasketFamilyAmount {
  readonly familyId: string | null;
  readonly averageHtCents: number;
}

/** Une semaine ou un mois ; le dernier point est en cours et s'arrête aujourd'hui. */
export interface BasketTrendPoint extends BasketFigures {
  readonly from: string;
  readonly to: string;
  /** Dans l'ordre de `families` de la vue ; leur somme est `averageHtCents`. */
  readonly families: readonly BasketFamilyAmount[];
  /** Le nombre de commandes de chaque taille ; leur somme est `orders`. */
  readonly tiers: Readonly<Record<BasketTier, number>>;
}

export interface BasketTrendView {
  readonly grain: BasketGrain;
  /** Les familles vendues sur la fenêtre, de la plus grosse à la plus petite. */
  readonly families: readonly BasketFamily[];
  readonly points: readonly BasketTrendPoint[];
}

/** Ce qu'une famille apporte au panier moyen par les commandes d'une taille. */
export interface BasketFlow extends BasketFamilyAmount {
  readonly tier: BasketTier;
}

export interface BasketPeriod extends BasketFigures {
  readonly from: string;
  readonly to: string;
  /** Leur somme est `averageHtCents` ; un flux nul est absent. */
  readonly flows: readonly BasketFlow[];
}

/** Ce qu'un article apporte au panier moyen, sur la période et sur la précédente. */
export interface BasketProduct extends BasketFamilyAmount {
  readonly sku: string;
  readonly name: string;
  readonly previousAverageHtCents: number;
}

export interface BasketReportView {
  readonly period: RevenuePeriodKey;
  /** Les familles vendues sur l'une des deux périodes, de la plus grosse à la plus petite. */
  readonly families: readonly BasketFamily[];
  readonly current: BasketPeriod;
  readonly previous: BasketPeriod;
  /** Du plus gros au plus petit apport sur la période. */
  readonly products: readonly BasketProduct[];
}
