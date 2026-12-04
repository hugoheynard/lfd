import { z } from "zod";

import { ADJUSTMENT_REASON_TEXT_MAX } from "./accounting-adjustment.js";
import {
  adjustmentDraftRevisionSchema,
  adjustmentDraftSkuSchema,
} from "./accounting-adjustment-draft.js";
import {
  DELIVERED_SUPPLEMENT_REASON_CODES,
  SUPPLEMENT_DRAFT_LINES_MAX,
} from "./accounting-delivered-supplement.js";
import { orderSaleUnitSchema } from "./order.js";

/**
 * **Le brouillon de « Des articles en plus »**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) :
 * la saisie en cours du complément, une ligne par article, chacune pouvant
 * être à moitié saisie.
 *
 * Réponses : celles de tous les brouillons (`accounting-adjustment-draft.ts`).
 */

/** La borne de la saisie, celle de la route de proposition : le brouillon la reprend. */
export { SUPPLEMENT_DRAFT_LINES_MAX };

/**
 * Une ligne du brouillon : chaque champ peut manquer — elle est en cours de
 * saisie —, mais aucun n'est mal formé. L'aperçu, lui, juge la ligne.
 */
export const supplementDraftLineSchema = z.strictObject({
  sku: adjustmentDraftSkuSchema.optional(),
  quantity: z.number().int().min(1).optional(),
  saleUnit: orderSaleUnitSchema.optional(),
});
export type SupplementDraftLinePayload = z.infer<typeof supplementDraftLineSchema>;

/**
 * **Le schéma SOUPLE du brouillon** : il range la saisie, il ne la juge pas.
 * Tout champ peut manquer ; une valeur présente est bien formée.
 */
export const supplementDraftPayloadSchema = z.strictObject({
  lines: z.array(supplementDraftLineSchema).max(SUPPLEMENT_DRAFT_LINES_MAX).optional(),
  reasonCode: z.enum(DELIVERED_SUPPLEMENT_REASON_CODES).optional(),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).optional(),
});
export type SupplementDraftPayload = z.infer<typeof supplementDraftPayloadSchema>;

/**
 * `PUT admin/accounting/adjustments/orders/:orderId/supplement/draft` —
 * remplace la saisie du brouillon ouvert, ou l'ouvre. `revision` est celle
 * lue (`0` : aucun brouillon lu). Une saisie égale est acceptée sans écrire ;
 * une saisie différente sur une révision dépassée est refusée (409). Réponse
 * `200` : `AdjustmentDraftSavedView`.
 */
export const saveSupplementDraftPayloadSchema = z.strictObject({
  revision: adjustmentDraftRevisionSchema,
  payload: supplementDraftPayloadSchema,
});
export type SaveSupplementDraftPayload = z.infer<typeof saveSupplementDraftPayloadSchema>;
