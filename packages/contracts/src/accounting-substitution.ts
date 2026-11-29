import { z } from "zod";

import { ADJUSTMENT_REASON_TEXT_MAX } from "./accounting-adjustment.js";
import {
  deliveredCorrectionSeenSchema,
  type DeliveredCorrectionLineView,
} from "./accounting-delivered-correction.js";
import {
  deliveredSupplementSeenSchema,
  type DeliveredSupplementLineView,
} from "./accounting-delivered-supplement.js";
import { orderSaleUnitSchema } from "./order.js";

/**
 * **Le remplacement d'un article** (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 35, partie 7, révisé par le § 36) : un article manquait, et l'équipe en a
 * mis un autre à la place sans le saisir. En un seul geste, le bon remis de la
 * commande perd l'article remplacé (une nouvelle version, le solde suit) et le
 * remplaçant entre par un complément — jamais plus cher que ce que le bon a
 * perdu. Quatrième geste de la validation à deux.
 *
 * Lire l'aperçu : `b2b_accounting_adjustments:read` ; proposer :
 * `b2b_accounting_adjustments:write`.
 */

/**
 * Pourquoi le remplacement n'a pas été saisi — une liste fermée, que le taux
 * de commandes sans rattrapage détaille. `other` exige un texte.
 * 🔴 Valeurs écrites en base (CHECK de la proposition, de la trace, de la
 * correction et du lien du complément).
 */
export const SUBSTITUTION_REASON_CODES = ["substitution_not_declared", "other"] as const;
export type SubstitutionReasonCode = (typeof SUBSTITUTION_REASON_CODES)[number];

/** Les libellés des motifs : la trace, la correction, le lien et la cloche les écrivent. */
export const SUBSTITUTION_REASON_LABELS: Readonly<Record<SubstitutionReasonCode, string>> = {
  substitution_not_declared: "Article remplacé non saisi",
  other: "Autre",
};

/**
 * Le libellé de la remise qui ramène le remplaçant au prix de l'article
 * remplacé : le bon du complément et la facture l'impriment tel quel.
 */
export const SUBSTITUTION_CEILING_LABEL = "Ramené au prix de l'article remplacé";

/**
 * Ce qui a été remplacé, et par quoi. L'article remplacé se dit dans l'unité
 * de sa ligne sur le bon remis (des grammes pour un article au poids) ; le
 * remplaçant, en pièces sauf mention. Que l'un ne soit pas l'autre, que le
 * remplacé soit sur le bon et que le remplaçant ait son taux de TVA : le
 * domaine le juge.
 */
export const substitutionArticlesSchema = z.strictObject({
  replaced: z.strictObject({
    sku: z.string().trim().min(1),
    quantity: z.number().int().min(1),
  }),
  replacement: z.strictObject({
    sku: z.string().trim().min(1),
    quantity: z.number().int().min(1),
    saleUnit: orderSaleUnitSchema.default("piece"),
  }),
});
export type SubstitutionArticlesPayload = z.infer<typeof substitutionArticlesSchema>;

/**
 * **Ce que l'auteur a vu** : les deux totaux du bon remis (avant et après la
 * correction), ceux du complément et ses prix unitaires, et la remise qui le
 * ramène au prix de l'article remplacé. Le geste exige de les retrouver avant
 * d'écrire.
 */
export const substitutionSeenSchema = z.strictObject({
  correction: deliveredCorrectionSeenSchema,
  supplement: deliveredSupplementSeenSchema,
  ceilingCents: z.number().int().min(0),
});
export type SubstitutionSeenView = z.infer<typeof substitutionSeenSchema>;

/**
 * `POST admin/accounting/adjustments/orders/:orderId/substitution/preview` —
 * une lecture en POST : les articles sont dans le corps. Rien n'est écrit.
 */
export const previewSubstitutionPayloadSchema = substitutionArticlesSchema;
export type PreviewSubstitutionPayload = z.infer<typeof previewSubstitutionPayloadSchema>;

/**
 * L'aperçu : le bon remis ligne à ligne avant et après, le complément au prix
 * de la passation de la commande, la remise de plafond, et les deux totaux
 * que le client paiera avant et après (`totalAfterCents` ≤ `totalBeforeCents`)
 * — ou le refus.
 */
export type SubstitutionPreviewView =
  | {
      readonly kind: "possible";
      readonly seen: SubstitutionSeenView;
      readonly noteNumber: string;
      readonly correctionLines: readonly DeliveredCorrectionLineView[];
      /** Le jour de réception de la commande, `AAAA-MM-JJ` : celui du complément. */
      readonly receivedOn: string;
      /** L'instant de la passation de la commande, ISO : celui du prix du remplaçant. */
      readonly pricedAsOf: string;
      readonly supplementLines: readonly DeliveredSupplementLineView[];
      /** Les remises du complément, plafond compris, en centimes HT. */
      readonly discountCents: number;
      /** Le bon remis et le complément, TTC, après le geste. */
      readonly totalAfterCents: number;
    }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/**
 * `POST admin/accounting/adjustments/orders/:orderId/substitution/proposal` —
 * « Un article remplacé », une fois par intention (`Idempotency-Key`). Rien
 * n'est écrit sur la commande : la proposition attend la validation d'une
 * autre personne.
 *
 * `seen` est celui que l'aperçu a montré : le serveur refait l'aperçu et
 * refuse s'il diffère. Réponse `201` : `CreatedIdResponse` — l'id de la
 * proposition.
 */
export const proposeSubstitutionPayloadSchema = substitutionArticlesSchema.extend({
  reasonCode: z.enum(SUBSTITUTION_REASON_CODES),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
  seen: substitutionSeenSchema,
});
export type ProposeSubstitutionPayload = z.infer<typeof proposeSubstitutionPayloadSchema>;

/** Ce que propose un remplacement : l'article remplacé, le remplaçant, et `seen`. */
export interface SubstitutionActView {
  readonly gesture: "substitution";
  readonly replaced: { readonly sku: string; readonly quantity: number };
  readonly replacement: {
    readonly sku: string;
    readonly quantity: number;
    readonly saleUnit: "piece" | "weight";
  };
  readonly seen: SubstitutionSeenView;
}
