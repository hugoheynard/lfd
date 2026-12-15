import { z } from "zod";

import {
  ADJUSTMENT_REASON_TEXT_MAX,
  adjustmentDraftRevisionSchema,
  adjustmentDraftSkuSchema,
  DELIVERED_REVIEW_LINES_MAX,
  DELIVERED_REVIEW_MOVED_ORDERS_MAX,
  DELIVERED_REVIEW_REASON_CODES,
  DELIVERED_REVIEW_TAKEN_OVER_MAX,
  GESTURE_REASON_CODES,
  ONE_OFF_GESTURE_MODES,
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
 * livré, les remplacements, les articles en plus, les gestes commerciaux, leurs
 * motifs propres, le motif commun et le prix des remplaçants. Chaque champ peut manquer, aucun
 * n'est mal formé : seul l'aperçu juge la saisie.
 *
 * Réponses : celles de tous les brouillons (`accounting-adjustment-draft.ts`).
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
  /** L'article d'origine laissé au client ; absent : repris (un brouillon écrit avant ce choix). */
  originalKept: z.boolean().optional(),
  /** Le prix de CE remplacement ; absent : celui de la revue (`replacementPricing`). */
  pricing: z.enum(SUBSTITUTION_PRICINGS).optional(),
  reason: deliveredReviewDraftReasonSchema.optional(),
});

/** Un article en plus en cours de saisie. */
export const deliveredReviewDraftExtraSchema = z.strictObject({
  sku: adjustmentDraftSkuSchema.optional(),
  quantity: draftQuantitySchema.optional(),
  saleUnit: orderSaleUnitSchema.optional(),
  reason: deliveredReviewDraftReasonSchema.optional(),
});

/**
 * Un geste commercial en cours de saisie :
 * la ligne, le nombre d'articles, la forme, sa valeur (points de base d'un
 * pourcentage, millicentimes d'un prix par article) et le motif.
 */
export const deliveredReviewDraftGestureSchema = z.strictObject({
  sku: adjustmentDraftSkuSchema.optional(),
  quantity: draftQuantitySchema.optional(),
  mode: z.enum(ONE_OFF_GESTURE_MODES).optional(),
  value: z.number().int().min(0).optional(),
  reasonCode: z.enum(GESTURE_REASON_CODES).optional(),
  reasonNote: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).optional(),
});
export type DeliveredReviewDraftGesturePayload = z.infer<typeof deliveredReviewDraftGestureSchema>;

/** Les anciens gestes du livré dont la revue reprend le brouillon. */
export const TAKEN_OVER_DRAFT_GESTURES = [
  "delivered_correction",
  "supplement",
  "substitution",
] as const;

/**
 * Un brouillon d'un ancien geste repris par la revue : sa référence, à la
 * révision lue — clos quand la revue est proposée —, son geste et l'heure de
 * sa dernière saisie, que le panneau rouvert redit.
 */
export const deliveredReviewTakenOverSchema = z.strictObject({
  id: z.string().min(1),
  revision: adjustmentDraftRevisionSchema,
  gesture: z.enum(TAKEN_OVER_DRAFT_GESTURES),
  updatedAt: z.string().min(1),
});
export type DeliveredReviewTakenOverPayload = z.infer<typeof deliveredReviewTakenOverSchema>;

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
  /**
   * L'état voulu des gestes du bon, en entier : absent, il n'a pas été touché ;
   * `[]`, tous sont retirés. Les deux se rangent et se relisent tels quels.
   */
  noteGestures: z
    .array(deliveredReviewDraftGestureSchema)
    .max(DELIVERED_REVIEW_LINES_MAX)
    .optional(),
  /** Les compléments « geste commercial » à ramener sur le bon, par identifiant. */
  movedGestureOrders: z
    .array(z.string().trim().min(1))
    .max(DELIVERED_REVIEW_MOVED_ORDERS_MAX)
    .optional(),
  /** @deprecated Les gestes d'un brouillon d'avant `noteGestures` : lus, plus proposables. */
  gestures: z.array(deliveredReviewDraftGestureSchema).max(DELIVERED_REVIEW_LINES_MAX).optional(),
  replacementPricing: z.enum(SUBSTITUTION_PRICINGS).optional(),
  reasonCode: z.enum(DELIVERED_REVIEW_REASON_CODES).optional(),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).optional(),
  takenOver: z
    .array(deliveredReviewTakenOverSchema)
    .max(DELIVERED_REVIEW_TAKEN_OVER_MAX)
    .optional(),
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
