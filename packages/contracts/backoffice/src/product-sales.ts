import type { z } from "zod";

import { revenueReportQuerySchema, type RevenuePeriodKey } from "./revenue-report.js";

/**
 * ── Les VENTES PAR PRODUIT de La Folie Coffee ───────────────────────────────
 *
 * `GET /admin/growth/products?period=month|30|90|365[&month=AAAA-MM]` →
 * `ProductSalesView`, sous `b2b_growth:read`
 * (`documentation/commandes/plan-analytics-produit.md`, Q1).
 *
 * Les commandes comptées sont celles du chiffre d'affaires, sur les mêmes
 * périodes : la requête est celle du CA, mot pour mot.
 *
 * Le chiffre d'un produit est la somme HT de ses lignes **avant** les remises
 * portées par la commande et hors livraison : la somme des produits n'est donc
 * pas le CA marchandises, et la vue porte les deux pour montrer l'écart.
 */
export const productSalesQuerySchema = revenueReportQuerySchema;
export type ProductSalesQuery = z.infer<typeof productSalesQuerySchema>;

/**
 * Ce qu'un produit a fait sur une période. Les quantités ne s'additionnent
 * que par unité : une ligne vendue au poids compte des grammes, jamais des pièces.
 */
export interface ProductSalesFigures {
  /** Les commandes distinctes qui portent le produit. */
  readonly orders: number;
  readonly pieces: number;
  readonly weightGrams: number;
  /** HT des lignes, avant remises de commande et livraison. */
  readonly revenueHtCents: number;
}

/** `null` : le SKU n'est plus (ou pas) au catalogue servi — « Hors catalogue ». */
export type ProductFamilyId = string | null;

export interface ProductSalesRow extends ProductSalesFigures {
  readonly sku: string;
  /** Le nom de la ligne la plus récente. */
  readonly name: string;
  readonly familyId: ProductFamilyId;
  readonly familyName: string;
  readonly previous: ProductSalesFigures;
}

/** Une famille : la somme de ses produits. Le nombre de commandes ne s'y additionne pas. */
export interface ProductFamilySales {
  readonly familyId: ProductFamilyId;
  readonly name: string;
  readonly products: number;
  readonly revenueHtCents: number;
  readonly previousRevenueHtCents: number;
}

/** Ce que les produits ne disent pas seuls : le CA marchandises de la même période. */
export interface ProductSalesTotals {
  /** La somme des produits : HT des lignes, avant remises de commande et livraison. */
  readonly linesHtCents: number;
  /** Le CA marchandises HT de la page Chiffre d'affaires : remises de commande déduites. */
  readonly goodsHtCents: number;
}

export interface ProductSalesPeriod extends ProductSalesTotals {
  /** `AAAA-MM-JJ`, bornes comprises, jours de passation à Paris. */
  readonly from: string;
  readonly to: string;
}

export interface ProductSalesView {
  readonly period: RevenuePeriodKey;
  readonly current: ProductSalesPeriod;
  readonly previous: ProductSalesPeriod;
  /** HT décroissant sur la période, puis sur la précédente ; un produit vendu seulement avant y est. */
  readonly products: readonly ProductSalesRow[];
  /** HT décroissant sur la période ; « Hors catalogue » à sa place dans l'ordre. */
  readonly families: readonly ProductFamilySales[];
}
