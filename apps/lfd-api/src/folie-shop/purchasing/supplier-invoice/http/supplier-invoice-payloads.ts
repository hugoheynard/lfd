import { z } from "zod";

import { SUPPLIER_INVOICE_STATUSES } from "../domain/entities/supplier-invoice.js";
import { INVOICE_GAP_KINDS } from "../domain/services/invoice-gaps.js";

/**
 * Forme des corps des gestes sur une facture fournisseur. Les quantités, les
 * prix, les dates et les motifs ne sont PAS vérifiés ici : l'agrégat les
 * refuse dans ses mots.
 */

export const draftInvoiceSchema = z.strictObject({
  supplierId: z.string().min(1),
  number: z.string(),
  issuedOn: z.string(),
  currencyCode: z.string(),
});
export type DraftInvoiceBody = z.infer<typeof draftInvoiceSchema>;

export const invoiceDetailsSchema = z.strictObject({ number: z.string(), issuedOn: z.string() });
export type InvoiceDetailsBody = z.infer<typeof invoiceDetailsSchema>;

export const invoiceLineSchema = z.strictObject({
  pieces: z.number(),
  unitPriceMinor: z.number(),
});
export type InvoiceLineBody = z.infer<typeof invoiceLineSchema>;

export const acceptGapSchema = z.strictObject({
  kind: z.enum(INVOICE_GAP_KINDS),
  /** Les pièces de l'écart telles que l'écran les montrait : s'il a changé, le geste est refusé. */
  pieces: z.number(),
  reason: z.string(),
});
export type AcceptGapBody = z.infer<typeof acceptGapSchema>;

export const reverseInvoiceSchema = z.strictObject({ reason: z.string() });
export type ReverseInvoiceBody = z.infer<typeof reverseInvoiceSchema>;

export const invoiceStatusQuerySchema = z.strictObject({
  status: z.enum(SUPPLIER_INVOICE_STATUSES).default("draft"),
});
export type InvoiceStatusQuery = z.infer<typeof invoiceStatusQuerySchema>;
