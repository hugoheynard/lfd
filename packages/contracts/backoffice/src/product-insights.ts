import { z } from "zod";

import {
  basketReportQuerySchema,
  basketTrendQuerySchema,
  type BasketGrain,
} from "./basket-report.js";
import type { ProductFamilyId } from "./product-sales.js";
import type { RevenuePeriodKey } from "./revenue-report.js";

/**
 * ── LES PRODUITS DANS LE TEMPS, ENSEMBLE, ET PAR LEUR NOM ───────────────────
 *
 * `GET /admin/growth/products/trend?grain=week|month` → `ProductSalesTrendView`
 * `GET /admin/growth/products/:sku/companions?period=…` → `ProductCompanionsView`
 * `GET /admin/growth/products/search?q=` → `ProductSearchView`
 * sous `b2b_growth:read` (`documentation/commandes/les-ventes-par-produit.md`).
 *
 * Même périmètre et même chiffre que les ventes par produit : le HT des lignes,
 * avant remises de commande et livraison.
 */
export const productSalesTrendQuerySchema = basketTrendQuerySchema;
export type ProductSalesTrendQuery = z.infer<typeof productSalesTrendQuerySchema>;

export const productCompanionsQuerySchema = basketReportQuerySchema;
export type ProductCompanionsQuery = z.infer<typeof productCompanionsQuerySchema>;

const SEARCH_MIN_LENGTH = 2;
const SEARCH_MAX_LENGTH = 100;

export const productSearchQuerySchema = z.strictObject({
  q: z
    .string()
    .trim()
    .min(SEARCH_MIN_LENGTH, "au moins 2 caractères")
    .max(SEARCH_MAX_LENGTH, "100 caractères au plus"),
});
export type ProductSearchQuery = z.infer<typeof productSearchQuerySchema>;

/** Une semaine ou un mois ; le dernier est en cours et s'arrête aujourd'hui. */
export interface ProductSalesTrendSpan {
  readonly from: string;
  readonly to: string;
}

/** `revenueHtCents` suit l'ordre de `spans` ; un pas sans vente vaut zéro. */
export interface ProductSalesTrendSeries {
  readonly familyId: ProductFamilyId;
  readonly name: string;
  readonly revenueHtCents: readonly number[];
}

export interface ProductSalesTrendProduct extends ProductSalesTrendSeries {
  readonly sku: string;
}

export interface ProductSalesTrendView {
  readonly grain: BasketGrain;
  readonly spans: readonly ProductSalesTrendSpan[];
  /** De la plus grosse à la plus petite ; chacune est la somme de ses produits. */
  readonly families: readonly ProductSalesTrendSeries[];
  /** Du plus gros au plus petit. */
  readonly products: readonly ProductSalesTrendProduct[];
}

/** Un article présent dans les mêmes commandes que le produit. */
export interface ProductCompanion {
  readonly sku: string;
  readonly name: string;
  /** Les commandes qui portent les deux. */
  readonly togetherOrders: number;
  /** Toutes celles qui portent cet article : sa popularité, avec ou sans le produit. */
  readonly orders: number;
}

export interface ProductCompanionsView {
  readonly sku: string;
  readonly name: string;
  readonly period: RevenuePeriodKey;
  readonly from: string;
  readonly to: string;
  /** Les commandes de la période, toutes confondues. */
  readonly allOrders: number;
  /** Celles qui portent le produit. */
  readonly productOrders: number;
  /** Du plus souvent au moins souvent avec lui, dix au plus. */
  readonly companions: readonly ProductCompanion[];
}

export interface ProductSearchHit {
  readonly sku: string;
  readonly name: string;
  /** Au catalogue servi aujourd'hui ; un produit retiré garde ses statistiques. */
  readonly served: boolean;
}

export interface ProductSearchView {
  readonly products: readonly ProductSearchHit[];
}
