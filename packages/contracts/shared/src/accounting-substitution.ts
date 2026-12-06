import { z } from "zod";

import { ADJUSTMENT_REASON_TEXT_MAX } from "./accounting-adjustment.js";
import { proposalDraftReferenceSchema } from "./accounting-adjustment-draft.js";
import {
  deliveredCorrectionSeenSchema,
  type DeliveredCorrectionLineView,
  type DeliveredCorrectionValueChangeView,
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
 * **Une ligne** : ce qui a été remplacé, et par quoi. L'article remplacé se
 * dit dans l'unité de sa ligne sur le bon remis (des grammes pour un article
 * au poids) ; le remplaçant, en pièces sauf mention. Que l'un ne soit pas
 * l'autre, que le remplacé soit sur le bon et que le remplaçant ait le taux
 * de son remplacé : le domaine le juge.
 */
export const substitutionLineSchema = z.strictObject({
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
export type SubstitutionLinePayload = z.infer<typeof substitutionLineSchema>;

/**
 * Les articles d'un remplacement : une ligne au moins, toutes remplacées en
 * un seul geste, au même prix choisi. Un article cité deux fois, un même
 * remplaçant sur deux lignes : le domaine les refuse en nommant la ligne.
 */
export const substitutionArticlesSchema = z.strictObject({
  lines: z.array(substitutionLineSchema).min(1),
});
export type SubstitutionArticlesPayload = z.infer<typeof substitutionArticlesSchema>;

/**
 * **La saisie** d'un remplacement : les lignes, et le prix — obligatoire, un
 * seul pour le geste entier.
 */
export const substitutionInputSchema = substitutionArticlesSchema.extend({
  pricing: z.enum(SUBSTITUTION_PRICINGS),
});
export type SubstitutionInputPayload = z.infer<typeof substitutionInputSchema>;

/** Le prix relu : absent, la proposition date d'avant le choix (`legacy_ceiling`). */
const storedPricingSchema = z.enum(SUBSTITUTION_READ_PRICINGS).default("legacy_ceiling");

/**
 * Une proposition rangée sous la forme à une ligne : le remplacé et le
 * remplaçant à la racine. Relue telle quelle — son intention s'empreinte sur
 * cette forme — et lue comme une ligne par {@link substitutionLinesOf}.
 */
export const substitutionSingleStoredPayloadSchema = substitutionLineSchema.extend({
  pricing: storedPricingSchema,
});

/**
 * **La relecture** de ce qu'une proposition a rangé : les lignes et le prix,
 * ou la forme à une ligne. Le prix absent se lit `legacy_ceiling`.
 */
export const substitutionStoredPayloadSchema = z.union([
  substitutionArticlesSchema.extend({ pricing: storedPricingSchema }),
  substitutionSingleStoredPayloadSchema,
]);
export type SubstitutionStoredPayload = z.infer<typeof substitutionStoredPayloadSchema>;

/** `true` : la proposition est rangée sous la forme à une ligne. */
export function isSingleStoredSubstitution(
  payload: SubstitutionStoredPayload,
): payload is z.infer<typeof substitutionSingleStoredPayloadSchema> {
  return !("lines" in payload);
}

/** Les lignes d'une proposition rangée, quelle que soit sa forme. */
export function substitutionLinesOf(
  payload: SubstitutionStoredPayload,
): readonly SubstitutionLinePayload[] {
  return isSingleStoredSubstitution(payload)
    ? [{ replaced: payload.replaced, replacement: payload.replacement }]
    : payload.lines;
}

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
      /**
       * Une commande offerte ou interne : sans argent, les totaux disent zéro ;
       * ce qu'elle vaut avant et après (bon corrigé et complément offert
       * compris) est ici. Absent pour une commande qui paie — et d'un serveur
       * plus ancien.
       */
      readonly withoutMoney?: DeliveredCorrectionValueChangeView;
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
  /**
   * Le brouillon d'où vient la saisie, et la révision lue : il passe
   * « proposé » avec la proposition, et une révision dépassée refuse.
   * Absent : une proposition sans brouillon, comme avant lui.
   */
  draft: proposalDraftReferenceSchema.optional(),
});
export type ProposeSubstitutionPayload = z.infer<typeof proposeSubstitutionPayloadSchema>;

/** L'article remplacé d'une ligne, servi. */
export interface SubstitutionReplacedView {
  readonly sku: string;
  readonly quantity: number;
}

/** Le remplaçant d'une ligne, servi. */
export interface SubstitutionReplacementView {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit: "piece" | "weight";
}

/**
 * Ce que propose un remplacement : ses lignes, et `seen` relu — son `pricing`
 * vaut `legacy_ceiling` sur une proposition d'avant le choix.
 *
 * `replaced` et `replacement` redisent la PREMIÈRE ligne, pour l'écran qui ne
 * lit pas encore `lines` ; ils partent quand il les lit.
 */
export interface SubstitutionActView {
  readonly gesture: "substitution";
  readonly lines: readonly {
    readonly replaced: SubstitutionReplacedView;
    readonly replacement: SubstitutionReplacementView;
  }[];
  readonly replaced: SubstitutionReplacedView;
  readonly replacement: SubstitutionReplacementView;
  readonly seen: SubstitutionStoredSeenView;
}
