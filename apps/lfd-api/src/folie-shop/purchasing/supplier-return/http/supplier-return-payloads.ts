import { z } from "zod";

import {
  SUPPLIER_RETURN_REASONS,
  SUPPLIER_RETURN_STATUSES,
} from "../domain/entities/supplier-return-state.js";

/**
 * Forme des corps des gestes sur un retour au fournisseur. Les quantités, les
 * dates, les montants et les motifs ne sont PAS vérifiés ici : l'agrégat les
 * refuse dans ses mots.
 */

export const draftReturnSchema = z.strictObject({
  supplierId: z.string().min(1),
  orderId: z.string().min(1).nullable(),
});
export type DraftReturnBody = z.infer<typeof draftReturnSchema>;

const lineKey = {
  sku: z.string(),
  locationId: z.string().min(1),
  binId: z.string().min(1),
};

export const returnLineSchema = z.strictObject({
  ...lineKey,
  pieces: z.number(),
  reason: z.enum(SUPPLIER_RETURN_REASONS),
});
export type ReturnLineBody = z.infer<typeof returnLineSchema>;

export const returnLineKeySchema = z.strictObject(lineKey);
export type ReturnLineKeyBody = z.infer<typeof returnLineKeySchema>;

export const refuseReturnSchema = z.strictObject({ reason: z.string() });
export type RefuseReturnBody = z.infer<typeof refuseReturnSchema>;

export const supplierCreditSchema = z.strictObject({
  number: z.string(),
  issuedOn: z.string(),
  currencyCode: z.string(),
  amountMinor: z.number(),
  /** En texte, comme la banque l'affiche ; `null` pour un avoir en euros. */
  perEuro: z.string().nullable(),
});
export type SupplierCreditBody = z.infer<typeof supplierCreditSchema>;

export const returnStatusQuerySchema = z.strictObject({
  status: z.enum(SUPPLIER_RETURN_STATUSES).default("draft"),
});
export type ReturnStatusQuery = z.infer<typeof returnStatusQuerySchema>;
