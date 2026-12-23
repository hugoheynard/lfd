/**
 * **Les ventes aux particuliers** (`admin/accounting/retail-sales`) : la date à
 * partir de laquelle la comptabilité les enregistre, et celles qui n'ont pas pu
 * l'être.
 */

import { z } from "zod";

/** `PUT admin/accounting/legal-entities/:legalEntityId/retail-sales-start` */
export const setRetailSalesStartPayloadSchema = z.strictObject({
  /** `AAAA-MM-JJ`, jamais avant aujourd'hui ; `null` retire la date tant qu'aucune vente n'existe. */
  startsOn: z.iso.date().nullable(),
});
export type SetRetailSalesStartPayload = z.infer<typeof setRetailSalesStartPayloadSchema>;

/** Pourquoi une vente n'est pas enregistrée, ou pas à jour de ses remboursements. */
export const UNRECORDED_RETAIL_SALE_REASONS = [
  "no_issuer",
  "several_issuers",
  "no_start_date",
  "refund_pending",
  "money_mismatch",
  "no_rate_detail",
  "total_mismatch",
  "vat_mismatch",
  "no_payment_account",
  "refund_exceeds_sale",
] as const;
export type UnrecordedRetailSaleReason = (typeof UNRECORDED_RETAIL_SALE_REASONS)[number];

/** Où en est une société. */
export interface RetailSalesEntityView {
  readonly legalEntityId: string;
  readonly name: string;
  /** `AAAA-MM-JJ` ; `null` : rien ne s'enregistre. */
  readonly startsOn: string | null;
  /** Une vente existe : la date ne change plus. */
  readonly startLocked: boolean;
  /** La date ne se pose qu'après le premier fichier de l'export comptable. */
  readonly hasLedgerExport: boolean;
}

/** Une vente à reprendre, et le geste qui la débloque. */
export interface UnrecordedRetailSaleView {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly reason: UnrecordedRetailSaleReason;
  readonly message: string;
  readonly reportedAt: string;
}

/** `GET admin/accounting/retail-sales` */
export interface RetailSalesStateView {
  readonly entities: readonly RetailSalesEntityView[];
  /** Les plus récentes d'abord. */
  readonly unrecorded: readonly UnrecordedRetailSaleView[];
}

/**
 * Ce qu'un passage a fait d'une commande :
 *
 * - `recorded` : la vente vient d'être enregistrée ;
 * - `up_to_date` : elle l'était déjà, ses remboursements sont à jour ;
 * - `waiting` : la commande n'est pas encore payée, ou pas encore soldée ;
 * - `not_a_sale` : rien à enregistrer (`message` dit pourquoi) ;
 * - `unrecorded` : elle reste à reprendre (`message` dit le geste).
 */
export const RETAIL_SALE_OUTCOMES = [
  "recorded",
  "up_to_date",
  "waiting",
  "not_a_sale",
  "unrecorded",
] as const;
export type RetailSaleOutcome = (typeof RETAIL_SALE_OUTCOMES)[number];

/** `POST admin/accounting/retail-sales/:orderId/retry` */
export interface RetailSaleRetryView {
  readonly outcome: RetailSaleOutcome;
  readonly message: string | null;
}
