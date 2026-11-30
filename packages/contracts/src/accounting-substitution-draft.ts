import { z } from "zod";

import { ADJUSTMENT_REASON_TEXT_MAX } from "./accounting-adjustment.js";
import { SUBSTITUTION_PRICINGS, SUBSTITUTION_REASON_CODES } from "./accounting-substitution.js";
import { orderSaleUnitSchema } from "./order.js";

/**
 * **Le brouillon d'« Un article remplacé »**
 * (`documentation/comptabilite/facturation/plan-prix-du-remplacement.md`, § 6.4) :
 * la saisie en cours, rangée au serveur et partagée par l'équipe — un
 * brouillon ouvert par commande. Il ne bloque rien, la facture ne le lit
 * pas ; « Proposer » le passe « proposé ».
 *
 * Lire, enregistrer et abandonner : `b2b_accounting_adjustments:write`.
 */

/** Au-delà, la saisie n'est plus un remplacement constaté : une borne du `jsonb` rangé. */
export const SUBSTITUTION_DRAFT_LINES_MAX = 50;

/** Un SKU saisi : absent tant qu'il n'est pas choisi, jamais vide. */
const draftSkuSchema = z.string().trim().min(1);
/** Une quantité saisie : absente tant qu'elle n'est pas tapée, jamais nulle ni négative. */
const draftQuantitySchema = z.number().int().min(1);

/**
 * Une ligne du brouillon : chaque champ peut manquer — elle est en cours de
 * saisie —, mais aucun n'est mal formé. L'aperçu, lui, juge la ligne.
 */
export const substitutionDraftLineSchema = z.strictObject({
  replaced: z
    .strictObject({
      sku: draftSkuSchema.optional(),
      quantity: draftQuantitySchema.optional(),
    })
    .optional(),
  replacement: z
    .strictObject({
      sku: draftSkuSchema.optional(),
      quantity: draftQuantitySchema.optional(),
      saleUnit: orderSaleUnitSchema.optional(),
    })
    .optional(),
});
export type SubstitutionDraftLinePayload = z.infer<typeof substitutionDraftLineSchema>;

/**
 * **Le schéma SOUPLE du brouillon** (§ 6.5) : il range la saisie, il ne la
 * juge pas. Tout champ peut manquer ; une valeur présente est bien formée.
 */
export const substitutionDraftPayloadSchema = z.strictObject({
  lines: z.array(substitutionDraftLineSchema).max(SUBSTITUTION_DRAFT_LINES_MAX).optional(),
  pricing: z.enum(SUBSTITUTION_PRICINGS).optional(),
  reasonCode: z.enum(SUBSTITUTION_REASON_CODES).optional(),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).optional(),
});
export type SubstitutionDraftPayload = z.infer<typeof substitutionDraftPayloadSchema>;

/**
 * `PUT admin/accounting/adjustments/orders/:orderId/substitution/draft` —
 * remplace la saisie du brouillon ouvert, ou l'ouvre. `revision` est celle
 * lue (`0` : aucun brouillon lu). Une saisie égale à celle du brouillon est
 * acceptée sans écrire ; une saisie différente sur une révision dépassée est
 * refusée (409), jamais écrasée. Réponse `200` :
 * {@link SubstitutionDraftSavedView}.
 */
export const saveSubstitutionDraftPayloadSchema = z.strictObject({
  revision: z.number().int().min(0),
  payload: substitutionDraftPayloadSchema,
});
export type SaveSubstitutionDraftPayload = z.infer<typeof saveSubstitutionDraftPayloadSchema>;

/** Le brouillon enregistré : son id, et la révision à renvoyer au prochain enregistrement. */
export interface SubstitutionDraftSavedView {
  readonly id: string;
  readonly revision: number;
}

/** Le brouillon vivant d'une commande, servi. */
export interface SubstitutionDraftView {
  readonly id: string;
  readonly revision: number;
  readonly payload: SubstitutionDraftPayload;
  /**
   * Le bon remis a changé depuis le début de la saisie (un autre rattrapage
   * validé) : les quantités ont été pensées contre un bon qui n'existe plus.
   */
  readonly noteChanged: boolean;
  /** ISO. */
  readonly updatedAt: string;
  /** La fiche staff qui l'a touché en dernier. */
  readonly updatedByStaffId: string;
}

/**
 * `GET admin/accounting/adjustments/orders/:orderId/substitution/draft` —
 * le brouillon vivant (ouvert, sur une commande pas encore engagée), ou
 * `null`.
 */
export interface SubstitutionDraftResponse {
  readonly draft: SubstitutionDraftView | null;
}
