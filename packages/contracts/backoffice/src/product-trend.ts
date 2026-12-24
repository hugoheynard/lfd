import { z } from "zod";

import { basketReportQuerySchema, clienteleFilter } from "./basket-report.js";
import {
  revenueBarsQuerySchema,
  type RevenueClient,
  type RevenueGrain,
  type RevenuePeriodKey,
} from "./revenue-report.js";

/**
 * ── L'ÉVOLUTION D'UN PRODUIT et SES CLIENTS ─────────────────────────────────
 *
 * `GET /admin/growth/products/:sku/bars?grain=day|week|month` → `ProductTrendView`
 * `GET /admin/growth/products/:sku/clients?period=…[&month=AAAA-MM]` → `ProductClientsView`
 * sous `b2b_growth:read` (`documentation/commandes/les-ventes-par-produit.md`).
 *
 * Les commandes comptées sont celles du chiffre d'affaires ; le chiffre d'un
 * produit est le HT de ses lignes, avant remises de commande et livraison.
 * Un SKU qui n'a ni ligne de commande ni article au catalogue rend 404.
 */
export const productTrendQuerySchema = revenueBarsQuerySchema.extend({
  clientele: clienteleFilter,
});
export type ProductTrendQuery = z.infer<typeof productTrendQuerySchema>;

export const productClientsQuerySchema = basketReportQuerySchema;
export type ProductClientsQuery = z.infer<typeof productClientsQuerySchema>;

/** Ce qu'un produit a fait sur une durée ; les grammes ne s'ajoutent jamais aux pièces. */
export interface ProductTrendFigures {
  readonly orders: number;
  readonly pieces: number;
  readonly weightGrams: number;
  /** HT des lignes, avant remises de commande et livraison. */
  readonly revenueHtCents: number;
}

export interface ProductTrendBar extends ProductTrendFigures {
  /** Premier jour de la barre, `AAAA-MM-JJ`. */
  readonly from: string;
  /** Dernier jour compté : aujourd'hui pour la barre en cours. */
  readonly to: string;
}

export interface ProductTrendView {
  readonly sku: string;
  /** Le nom de la ligne la plus récente, sinon celui du catalogue servi. */
  readonly name: string;
  readonly grain: RevenueGrain;
  /** De la plus ancienne à celle en cours ; une barre sans vente vaut zéro. */
  readonly bars: readonly ProductTrendBar[];
}

/** Un client du produit : la clé et le nom du chiffre d'affaires, les quantités du produit. */
export type ProductClient = Omit<RevenueClient, "revenueHtCents"> & ProductTrendFigures;

export interface ProductClientsView {
  readonly sku: string;
  readonly name: string;
  readonly period: RevenuePeriodKey;
  /** `AAAA-MM-JJ`, bornes comprises, jours de passation à Paris. */
  readonly from: string;
  readonly to: string;
  /** HT décroissant. */
  readonly clients: readonly ProductClient[];
}
