import { z } from "zod";

import { ADJUSTMENT_REASON_TEXT_MAX } from "./accounting-adjustment.js";

/**
 * **Le geste commercial sur une ligne remise**
 * (`documentation/comptabilite/facturation/plan-geste-sur-le-bon.md`) : dans
 * « Revoir le bon remis », N articles d'une ligne partie sont offerts, ou
 * réduits d'un pourcentage, ou à un prix par article. Le geste vit SUR le bon :
 * les articles restent livrés, seul leur prix change, jamais sous la limite de
 * prix de la commande. Un article porte plusieurs gestes.
 *
 * Changer l'état des gestes — poser, modifier, retirer — demande
 * `b2b_accounting_adjustments_gesture:write` en plus du droit de la revue.
 */

/**
 * La forme du geste : `offered` (0 €), `percent` (une baisse en points de
 * base, 1 à 10 000), `unit_price` (un prix par article HT, en millicentimes).
 * 🔴 Valeurs écrites en base (`order_lines.pricing_gesture.mode`).
 */
export const ONE_OFF_GESTURE_MODES = ["offered", "percent", "unit_price"] as const;
export type OneOffGestureMode = (typeof ONE_OFF_GESTURE_MODES)[number];

/**
 * Les motifs d'un geste ; `other` exige un texte. Le motif ne s'imprime
 * jamais : il est interne. 🔴 Valeurs écrites en base
 * (`order_lines.pricing_gesture.reasonCode`).
 */
export const GESTURE_REASON_CODES = [
  "damaged_goods",
  "quality_issue",
  "late_delivery",
  "goodwill",
  "other",
] as const;
export type GestureReasonCode = (typeof GESTURE_REASON_CODES)[number];

export const GESTURE_REASON_LABELS: Readonly<Record<GestureReasonCode, string>> = {
  damaged_goods: "Article abîmé",
  quality_issue: "Qualité",
  late_delivery: "Retard",
  goodwill: "Geste de fidélité",
  other: "Autre",
};

/**
 * Un geste sur la ligne `sku` du bon remis, pour `quantity` articles partis
 * (jamais plus que ce qui reste parti après la revue). `value` : les points
 * de base d'un `percent`, les millicentimes d'un `unit_price`, absent (ou
 * `null`) pour `offered` — le domaine juge l'accord entre les deux.
 */
export const deliveredReviewGestureSchema = z.strictObject({
  sku: z.string().trim().min(1),
  quantity: z.number().int().min(1),
  mode: z.enum(ONE_OFF_GESTURE_MODES),
  value: z.number().int().min(0).nullable().default(null),
  reasonCode: z.enum(GESTURE_REASON_CODES),
  reasonNote: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
});
export type DeliveredReviewGesturePayload = z.infer<typeof deliveredReviewGestureSchema>;

/**
 * Un geste du bon, chiffré : ce que la revue montre, et ce que `seen` engage.
 * Les deux prix sont FIGÉS quand le geste est posé, en millicentimes HT.
 */
export const deliveredReviewPricedGestureSchema = z.strictObject({
  sku: z.string().min(1),
  quantity: z.number().int().min(1),
  mode: z.enum(ONE_OFF_GESTURE_MODES),
  value: z.number().int().min(0).nullable(),
  reasonCode: z.string().min(1),
  reasonNote: z.string(),
  /** Le prix de la commande, avant le geste. */
  chainUnitMillicents: z.number().int().min(0),
  /** Le prix que le client paie. */
  unitPriceMillicents: z.number().int().min(0),
});
export type DeliveredReviewPricedGestureView = z.infer<typeof deliveredReviewPricedGestureSchema>;

/** Les gestes du bon avant et après la revue, dans l'ordre de leurs lignes. */
export const deliveredReviewNoteGesturesSeenSchema = z.strictObject({
  before: z.array(deliveredReviewPricedGestureSchema),
  after: z.array(deliveredReviewPricedGestureSchema),
});
export type DeliveredReviewNoteGesturesSeenView = z.infer<
  typeof deliveredReviewNoteGesturesSeenSchema
>;

/**
 * Un complément « geste commercial » ramené sur le bon de son origine : son
 * numéro et ce qu'il facturait. Il est annulé, en doublon de l'origine.
 */
export const deliveredReviewMovedGestureOrderSchema = z.strictObject({
  orderId: z.string().min(1),
  orderNumber: z.string().min(1),
  totalHtCents: z.number().int().min(0),
  totalCents: z.number().int().min(0),
});
export type DeliveredReviewMovedGestureOrderView = z.infer<
  typeof deliveredReviewMovedGestureOrderSchema
>;
