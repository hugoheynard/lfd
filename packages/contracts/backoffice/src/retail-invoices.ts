/**
 * **La facture d'une vente à un particulier**, établie à sa demande depuis la
 * fiche commande (`admin/accounting/orders/:orderId/retail-invoice`). Les règles
 * sont jugées par l'API, qui nomme chaque refus ; le schéma ne tient que la forme.
 */

import { z } from "zod";

import type { ManualInvoiceNoticeView } from "./manual-invoices.js";

const TEXT_MAX = 300;
const ADDRESS_LINES_MAX = 6;

/** `POST admin/accounting/orders/:orderId/retail-invoice` — à qui la facture est adressée. */
export const establishRetailInvoicePayloadSchema = z.strictObject({
  name: z.string().max(TEXT_MAX),
  /** Sans le pays. */
  addressLines: z.array(z.string().max(TEXT_MAX)).max(ADDRESS_LINES_MAX),
  /** ISO 3166-1 alpha-2. */
  countryCode: z.string().max(2),
  /** Facultatif : sans lui, la facture se télécharge et ne s'envoie pas. */
  email: z.string().max(TEXT_MAX).optional(),
});
export type EstablishRetailInvoicePayload = z.infer<typeof establishRetailInvoicePayloadSchema>;

/** Ce que rend « Établir la facture » : l'identifiant de la facture émise. */
export interface RetailInvoiceCreatedView {
  readonly id: string;
}

/** Ce qu'on sait déjà de l'acheteur : à relire et compléter, jamais à prendre tel quel. */
export interface RetailInvoicePrefillView {
  /** Vide : le compte n'a pas de nom. */
  readonly name: string;
  /** Vide : commande retirée, donc sans adresse de livraison. */
  readonly addressLines: readonly string[];
  /** `null` : pas de pays lisible. */
  readonly countryCode: string | null;
  readonly email: string | null;
}

/** La facture déjà établie. Son PDF : `GET admin/accounting/invoices/:invoiceId/pdf`. */
export interface EstablishedRetailInvoiceView {
  readonly invoiceId: string;
  readonly number: string;
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly buyerName: string;
  readonly totalTtcCents: number;
  /** La somme de ses avoirs, TTC. */
  readonly creditedTtcCents: number;
  readonly documentAvailable: boolean;
  /** « Envoyer » s'offre à l'état `held` seulement : retenue, avec une adresse. */
  readonly notice: ManualInvoiceNoticeView;
}

/**
 * « Enregistrer la vente passée », pour une commande d'avant la date de départ :
 * `POST admin/accounting/retail-sales/:orderId/record-past`.
 */
export interface PastRetailSaleView {
  /** Pourquoi elle ne peut pas être enregistrée ; `null` : le geste est offert. */
  readonly refusal: string | null;
  /** `AAAA-MM-JJ` — le jour que son écriture portera à l'export ; `null` avec un refus. */
  readonly entryDay: string | null;
}

/** `GET admin/accounting/orders/:orderId/retail-invoice` */
export interface RetailInvoiceDeskView {
  readonly orderId: string;
  readonly orderNumber: string;
  /** Pourquoi elle ne peut pas être établie ; `null` : « Établir la facture » est offert. */
  readonly refusal: string | null;
  /** `null` quand elle ne peut pas être établie. */
  readonly prefill: RetailInvoicePrefillView | null;
  readonly invoice: EstablishedRetailInvoiceView | null;
  /** Absent : la vente est enregistrée, ou la commande est celle d'un professionnel. */
  readonly pastSale?: PastRetailSaleView;
}
