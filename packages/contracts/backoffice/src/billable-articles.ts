/**
 * **Les articles des catalogues dans la facture libre**
 * (`documentation/comptabilite/facturation/plan-articles-de-la-facture-libre.md`,
 * § 2.4) : chercher un article, et lire son prix pour l'acheteur. Deux
 * familles de routes, parce que celle d'un client montre son tarif négocié.
 */

import { z } from "zod";

import { MANUAL_INVOICE_LINES_MAX } from "./manual-invoices.js";

/** Les catalogues où une ligne se prend. */
export const BILLABLE_ARTICLE_SOURCES = ["folie_coffee"] as const;
export type BillableArticleSource = (typeof BILLABLE_ARTICLE_SOURCES)[number];

const SEARCH_MAX = 100;
const REFERENCE_MAX = 100;

const searchText = () => z.string().trim().min(1).max(SEARCH_MAX);

/** Les lignes à tarifer ; un même article sur deux lignes cumule ses quantités. */
const pricedLines = () =>
  z
    .array(
      z.object({
        reference: z.string().min(1).max(REFERENCE_MAX),
        /** En millièmes d'unité : 1 pièce = 1000, 1 kg = 1000. */
        quantityThousandths: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(MANUAL_INVOICE_LINES_MAX);

/** Un acheteur hors annuaire : sa sorte s'il est à saisir, son identifiant s'il existe. */
export const billableOneOffBuyerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("business") }),
  z.object({ kind: z.literal("person") }),
  z.object({ kind: z.literal("existing"), oneOffBuyerId: z.string().min(1) }),
]);
export type BillableOneOffBuyer = z.infer<typeof billableOneOffBuyerSchema>;

/** `POST admin/accounting/manual-invoices/articles/company/search` */
export const searchCompanyArticlesPayloadSchema = z.object({
  companyId: z.string().min(1),
  text: searchText(),
});
export type SearchCompanyArticlesPayload = z.infer<typeof searchCompanyArticlesPayloadSchema>;

/** `POST admin/accounting/manual-invoices/articles/company/prices` */
export const priceCompanyArticlesPayloadSchema = z.object({
  companyId: z.string().min(1),
  lines: pricedLines(),
});
export type PriceCompanyArticlesPayload = z.infer<typeof priceCompanyArticlesPayloadSchema>;

/** `POST admin/accounting/manual-invoices/articles/one-off/search` */
export const searchOneOffArticlesPayloadSchema = z.object({
  buyer: billableOneOffBuyerSchema,
  text: searchText(),
});
export type SearchOneOffArticlesPayload = z.infer<typeof searchOneOffArticlesPayloadSchema>;

/** `POST admin/accounting/manual-invoices/articles/one-off/prices` */
export const priceOneOffArticlesPayloadSchema = z.object({
  buyer: billableOneOffBuyerSchema,
  lines: pricedLines(),
});
export type PriceOneOffArticlesPayload = z.infer<typeof priceOneOffArticlesPayloadSchema>;

/** Un article de catalogue, tel qu'une ligne le reprend. */
export interface BillableArticleView {
  readonly source: BillableArticleSource;
  /** Le SKU, imprimé comme référence de la ligne (BT-155). */
  readonly reference: string;
  readonly label: string;
  readonly unitCode: "H87" | "KGM";
  readonly vatRatePercent: number;
}

export interface BillableArticlesView {
  readonly articles: readonly BillableArticleView[];
}

/** Son prix pour l'acheteur, à la quantité demandée. */
export interface PricedBillableArticleView extends BillableArticleView {
  readonly status: "priced";
  /** Le prix unitaire HT de l'acheteur, en millicentimes. */
  readonly unitPriceMillicents: number;
  /** Le tarif du catalogue, avant ses tarifs, paliers et promotions. */
  readonly listPriceMillicents: number;
}

/** Pourquoi un article ne se tarife pas : la ligne se saisit alors à la main. */
export interface UnpricedBillableArticleView {
  readonly status: "unpriced";
  readonly reference: string;
  readonly reason: string;
}

export interface BillableArticlePricesView {
  /** Un par article demandé, dans l'ordre de sa première ligne. */
  readonly prices: readonly (PricedBillableArticleView | UnpricedBillableArticleView)[];
}
