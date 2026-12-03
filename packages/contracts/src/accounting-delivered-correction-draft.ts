import { z } from "zod";

import { ADJUSTMENT_REASON_TEXT_MAX } from "./accounting-adjustment.js";
import {
  adjustmentDraftRevisionSchema,
  adjustmentDraftSkuSchema,
} from "./accounting-adjustment-draft.js";
import { DELIVERED_CORRECTION_REASON_CODES } from "./accounting-delivered-correction.js";
import { MAX_ORDER_LINES } from "./order.js";

/**
 * **Le brouillon de « Corriger le livré »**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) :
 * la saisie en cours, rangée en ÉCARTS au bon remis. La fenêtre pré-remplit
 * chaque article à sa quantité remise ; le brouillon ne dit que ce qui en
 * diffère. Un article absent est « comme le bon » ; un champ vidé est `null`,
 * qui n'est pas « comme le bon ».
 *
 * Réponses : celles de tous les brouillons (`accounting-adjustment-draft.ts`).
 */

/**
 * Un écart au bon remis : l'article, et ce qui est tapé — une quantité (des
 * pièces, ou des grammes au poids), ou `null` pour un champ vidé.
 */
export const deliveredCorrectionDraftChangeSchema = z.strictObject({
  sku: adjustmentDraftSkuSchema,
  quantity: z.number().int().min(0).nullable(),
});
export type DeliveredCorrectionDraftChange = z.infer<typeof deliveredCorrectionDraftChangeSchema>;

/**
 * **Le schéma SOUPLE du brouillon** : il range la saisie, il ne la juge pas.
 * Tout champ peut manquer ; une valeur présente est bien formée. La borne est
 * celle des lignes d'une commande : une commande pleine s'enregistre.
 */
export const deliveredCorrectionDraftPayloadSchema = z.strictObject({
  changes: z.array(deliveredCorrectionDraftChangeSchema).max(MAX_ORDER_LINES).optional(),
  reasonCode: z.enum(DELIVERED_CORRECTION_REASON_CODES).optional(),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).optional(),
});
export type DeliveredCorrectionDraftPayload = z.infer<typeof deliveredCorrectionDraftPayloadSchema>;

/**
 * `PUT admin/accounting/adjustments/orders/:orderId/delivered-correction/draft`
 * — remplace la saisie du brouillon ouvert, ou l'ouvre. `revision` est celle
 * lue (`0` : aucun brouillon lu). Une saisie égale est acceptée sans écrire ;
 * une saisie différente sur une révision dépassée est refusée (409). Réponse
 * `200` : `AdjustmentDraftSavedView`.
 */
export const saveDeliveredCorrectionDraftPayloadSchema = z.strictObject({
  revision: adjustmentDraftRevisionSchema,
  payload: deliveredCorrectionDraftPayloadSchema,
});
export type SaveDeliveredCorrectionDraftPayload = z.infer<
  typeof saveDeliveredCorrectionDraftPayloadSchema
>;
