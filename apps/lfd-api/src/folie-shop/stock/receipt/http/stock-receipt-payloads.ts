import { z } from "zod";

import { RECEIPT_STATUSES } from "../domain/entities/receipt-state.js";
import { SCAN_CONDITIONS } from "../domain/entities/receipt-scan.js";

/**
 * Forme des corps des gestes d'une réception. Les quantités, les taux et les
 * dates ne sont PAS vérifiés ici : le domaine les refuse dans ses mots.
 */

export const openReceiptSchema = z.strictObject({
  shipmentId: z.string().min(1),
  /** Absente ou `null` : l'adresse de naissance de l'entrepôt. */
  binId: z.string().min(1).nullable().default(null),
});
export type OpenReceiptBody = z.infer<typeof openReceiptSchema>;

export const receivingBinSchema = z.strictObject({ binId: z.string().min(1) });
export type ReceivingBinBody = z.infer<typeof receivingBinSchema>;

const TEXT_MAX_LENGTH = 64;
/** Un poste resté sans réseau envoie ses lectures par lots. */
const READINGS_MAX = 500;

export const recordScansSchema = z.strictObject({
  scans: z
    .array(
      z.strictObject({
        scanId: z.string().min(1).max(TEXT_MAX_LENGTH),
        code: z.string().trim().min(1).max(TEXT_MAX_LENGTH),
        condition: z.enum(SCAN_CONDITIONS).default("good"),
      }),
    )
    .min(1)
    .max(READINGS_MAX),
});
export type RecordScansBody = z.infer<typeof recordScansSchema>;

export const receiptCountSchema = z.strictObject({ good: z.number(), damaged: z.number() });
export type ReceiptCountBody = z.infer<typeof receiptCountSchema>;

export const attachItemSchema = z.strictObject({ orderItemId: z.string().min(1) });
export type AttachItemBody = z.infer<typeof attachItemSchema>;

export const receiptRateSchema = z.strictObject({
  /** En décimal, tel que la banque l'affiche : 1 euro = `1.0832` dollar. */
  perEuro: z.string(),
  ratedOn: z.string(),
  source: z.string(),
});
export type ReceiptRateBody = z.infer<typeof receiptRateSchema>;

export const receiptStatusQuerySchema = z.strictObject({
  status: z.enum(RECEIPT_STATUSES).default("counting"),
});
export type ReceiptStatusQuery = z.infer<typeof receiptStatusQuerySchema>;
