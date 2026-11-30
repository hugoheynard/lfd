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
 * **Le remplacement d'un article** (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`, partie 7, révisé par le § 36) : un article manquait, et l'équipe en a
 * mis un autre à la place sans le saisir. En un seul geste, le bon remis de la
 * commande perd l'article remplacé (une nouvelle version, le solde suit) et le
 * remplaçant entre par un complément, au prix que l'équipe choisit
 * (`SUBSTITUTION_PRICINGS`). Quatrième geste de la validation à deux.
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
 * **Le prix du remplaçant**, choisi à la saisie — sans défaut :
 *
 * - `as_ordered` : au prix de l'article d'origine. Plus cher, le remplaçant est
 *   ramené par une remise à la base HT exacte que le bon perd, et la facture
 *   du mois reste la même au centime ; moins cher, le client paie moins.
 * - `replacement` : au prix de l'article de remplacement, plus cher ou moins
 *   cher. Le seul choix où le client peut payer plus qu'avant.
 */
export const SUBSTITUTION_PRICINGS = ["as_ordered", "replacement"] as const;
export type SubstitutionPricing = (typeof SUBSTITUTION_PRICINGS)[number];

/**
 * Le prix d'un remplacement relu : `legacy_ceiling` est celui d'une
 * proposition rangée sans choix de prix — le plafond TTC sur la baisse du
 * bon, jamais offert à la saisie.
 */
export const SUBSTITUTION_READ_PRICINGS = [...SUBSTITUTION_PRICINGS, "legacy_ceiling"] as const;
export type SubstitutionReadPricing = (typeof SUBSTITUTION_READ_PRICINGS)[number];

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
 * **La saisie** d'un remplacement : les articles, et le prix — obligatoire.
 */
export const substitutionInputSchema = substitutionArticlesSchema.extend({
  pricing: z.enum(SUBSTITUTION_PRICINGS),
});
export type SubstitutionInputPayload = z.infer<typeof substitutionInputSchema>;

/**
 * **La relecture** de ce qu'une proposition a rangé : les articles, et le
 * prix. Absent, la proposition date d'avant le choix et se lit
 * `legacy_ceiling`.
 */
export const substitutionStoredPayloadSchema = substitutionArticlesSchema.extend({
  pricing: z.enum(SUBSTITUTION_READ_PRICINGS).default("legacy_ceiling"),
});
export type SubstitutionStoredPayload = z.infer<typeof substitutionStoredPayloadSchema>;

/**
 * **Ce que l'auteur a vu** : les deux totaux du bon remis (avant et après la
 * correction), ceux du complément et ses prix unitaires, la remise qui le
 * ramène au prix commandé (HT, 0 sans elle), et le prix choisi. Le geste
 * exige de les retrouver avant d'écrire.
 */
export const substitutionSeenSchema = z.strictObject({
  correction: deliveredCorrectionSeenSchema,
  supplement: deliveredSupplementSeenSchema,
  ceilingCents: z.number().int().min(0),
  pricing: z.enum(SUBSTITUTION_PRICINGS),
});
export type SubstitutionSeenView = z.infer<typeof substitutionSeenSchema>;

/**
 * `seen` relu sur une proposition rangée : celui d'avant le choix du prix n'a
 * pas de `pricing`, et se lit `legacy_ceiling`.
 */
export const substitutionStoredSeenSchema = substitutionSeenSchema.extend({
  pricing: z.enum(SUBSTITUTION_READ_PRICINGS).default("legacy_ceiling"),
});
export type SubstitutionStoredSeenView = z.infer<typeof substitutionStoredSeenSchema>;

/**
 * `POST admin/accounting/adjustments/orders/:orderId/substitution/preview` —
 * une lecture en POST : les articles sont dans le corps. Rien n'est écrit.
 */
export const previewSubstitutionPayloadSchema = substitutionInputSchema;
export type PreviewSubstitutionPayload = z.infer<typeof previewSubstitutionPayloadSchema>;

/**
 * L'aperçu : le bon remis ligne à ligne avant et après, le complément au prix
 * de la passation de la commande, la remise de plafond, et les deux totaux
 * que le client paiera avant et après — `totalAfterCents` ≤
 * `totalBeforeCents`, sauf au prix du remplacement — ou le refus.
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
      /**
       * `true` : aucun tarif n'existait au jour de la commande d'origine pour
       * un article, et le complément est au prix d'aujourd'hui (Hugo,
       * 2026-11-30). Facultatif : un serveur plus ancien ne le sert pas.
       */
      readonly pricedToday?: boolean;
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
export const proposeSubstitutionPayloadSchema = substitutionInputSchema.extend({
  reasonCode: z.enum(SUBSTITUTION_REASON_CODES),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
  seen: substitutionSeenSchema,
});
export type ProposeSubstitutionPayload = z.infer<typeof proposeSubstitutionPayloadSchema>;

/**
 * Ce que propose un remplacement : l'article remplacé, le remplaçant, et
 * `seen` relu — son `pricing` vaut `legacy_ceiling` sur une proposition
 * d'avant le choix.
 */
export interface SubstitutionActView {
  readonly gesture: "substitution";
  readonly replaced: { readonly sku: string; readonly quantity: number };
  readonly replacement: {
    readonly sku: string;
    readonly quantity: number;
    readonly saleUnit: "piece" | "weight";
  };
  readonly seen: SubstitutionStoredSeenView;
}
