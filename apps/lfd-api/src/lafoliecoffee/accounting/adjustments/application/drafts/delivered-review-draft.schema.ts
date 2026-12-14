import { z } from "zod";

import {
  ADJUSTMENT_REASON_TEXT_MAX,
  adjustmentDraftRevisionSchema,
  adjustmentDraftSkuSchema,
  DELIVERED_REVIEW_LINES_MAX,
  DELIVERED_REVIEW_REASON_CODES,
  orderSaleUnitSchema,
  SUBSTITUTION_PRICINGS,
  type AdjustmentDraftResponse,
  type AdjustmentDraftSavedView,
  type AdjustmentDraftView,
} from "@lfd/contracts";

/**
 * **Le brouillon de « Revoir le bon remis »**
 * (`documentation/comptabilite/facturation/plan-revoir-le-bon-remis.md`, § 2.9) :
 * un brouillon par commande, qui ne garde que les écarts au bon remis — le
 * livré, les remplacements, les articles en plus, leurs motifs propres, le
 * motif commun et le prix des remplaçants. Chaque champ peut manquer, aucun
 * n'est mal formé : seul l'aperçu juge la saisie.
 *
 * Réponses : celles de tous les brouillons (`accounting-adjustment-draft.ts`).
 * Rangé avec sa route tant qu'aucun front ne l'importe (porte
 * `contracts-audiences`) : le panneau du lot C le fera remonter au paquet du
 * back-office.
 * Lire, enregistrer et abandonner : `b2b_accounting_adjustments:write`.
 */

/** Une quantité saisie : absente tant qu'elle n'est pas tapée, jamais négative. */
const draftQuantitySchema = z.number().int().min(1);

/** Un motif propre en cours de saisie. */
export const deliveredReviewDraftReasonSchema = z.strictObject({
  code: z.enum(DELIVERED_REVIEW_REASON_CODES).optional(),
  text: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).optional(),
});

/** Le livré d'un article en cours de saisie. */
export const deliveredReviewDraftCorrectionSchema = z.strictObject({
  sku: adjustmentDraftSkuSchema.optional(),
  delivered: z.number().int().min(0).optional(),
  reason: deliveredReviewDraftReasonSchema.optional(),
});

/** Un remplacement en cours de saisie. */
export const deliveredReviewDraftReplacementSchema = z.strictObject({
  replacedSku: adjustmentDraftSkuSchema.optional(),
  replacedQuantity: draftQuantitySchema.optional(),
  replacementSku: adjustmentDraftSkuSchema.optional(),
  replacementQuantity: draftQuantitySchema.optional(),
  replacementSaleUnit: orderSaleUnitSchema.optional(),
  reason: deliveredReviewDraftReasonSchema.optional(),
});

/** Un article en plus en cours de saisie. */
export const deliveredReviewDraftExtraSchema = z.strictObject({
  sku: adjustmentDraftSkuSchema.optional(),
  quantity: draftQuantitySchema.optional(),
  saleUnit: orderSaleUnitSchema.optional(),
  reason: deliveredReviewDraftReasonSchema.optional(),
});

/** **Le schéma SOUPLE du brouillon** : il range la saisie, il ne la juge pas. */
export const deliveredReviewDraftPayloadSchema = z.strictObject({
  corrections: z
    .array(deliveredReviewDraftCorrectionSchema)
    .max(DELIVERED_REVIEW_LINES_MAX)
    .optional(),
  replacements: z
    .array(deliveredReviewDraftReplacementSchema)
    .max(DELIVERED_REVIEW_LINES_MAX)
    .optional(),
  extras: z.array(deliveredReviewDraftExtraSchema).max(DELIVERED_REVIEW_LINES_MAX).optional(),
  replacementPricing: z.enum(SUBSTITUTION_PRICINGS).optional(),
  reasonCode: z.enum(DELIVERED_REVIEW_REASON_CODES).optional(),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).optional(),
});
export type DeliveredReviewDraftPayload = z.infer<typeof deliveredReviewDraftPayloadSchema>;
export type DeliveredReviewDraftReasonPayload = z.infer<typeof deliveredReviewDraftReasonSchema>;

/**
 * `PUT admin/accounting/adjustments/orders/:orderId/delivered-review/draft` —
 * remplace la saisie du brouillon ouvert, ou l'ouvre. `revision` est celle
 * lue (`0` : aucun brouillon lu) ; une révision dépassée refuse (409).
 */
export const saveDeliveredReviewDraftPayloadSchema = z.strictObject({
  revision: adjustmentDraftRevisionSchema,
  payload: deliveredReviewDraftPayloadSchema,
});
export type SaveDeliveredReviewDraftPayload = z.infer<typeof saveDeliveredReviewDraftPayloadSchema>;

export type DeliveredReviewDraftSavedView = AdjustmentDraftSavedView;
export type DeliveredReviewDraftView = AdjustmentDraftView<DeliveredReviewDraftPayload>;

/** `GET …/orders/:orderId/delivered-review/draft` — le brouillon vivant, ou `null`. */
export type DeliveredReviewDraftResponse = AdjustmentDraftResponse<DeliveredReviewDraftPayload>;
