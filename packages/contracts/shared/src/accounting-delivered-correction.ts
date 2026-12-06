import { z } from "zod";

import { ADJUSTMENT_REASON_TEXT_MAX } from "./accounting-adjustment.js";
import { proposalDraftReferenceSchema } from "./accounting-adjustment-draft.js";
import type { SettlementRegime } from "./order-sheet.js";

/**
 * **Le livré corrigé** (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : un client a reçu moins que son bon remis ne le dit, et
 * personne ne l'a saisi au départ. L'équipe propose ce qui est vraiment parti,
 * une autre personne valide ; le bon remis prend une nouvelle version et le
 * solde suit. Second geste de la validation à deux.
 *
 * Lire l'aperçu : `b2b_accounting_adjustments:read` ; proposer :
 * `b2b_accounting_adjustments:write`.
 */

/**
 * Pourquoi le livré n'a pas été saisi au départ — une liste fermée, que le
 * taux de commandes sans rattrapage détaille. `other` exige un texte.
 * 🔴 Valeurs écrites en base (CHECK de la proposition et de la trace).
 */
export const DELIVERED_CORRECTION_REASON_CODES = ["shortfall_not_declared", "other"] as const;
export type DeliveredCorrectionReasonCode = (typeof DELIVERED_CORRECTION_REASON_CODES)[number];

/** Les libellés des motifs : la trace, la correction et la cloche les écrivent en toutes lettres. */
export const DELIVERED_CORRECTION_REASON_LABELS: Readonly<
  Record<DeliveredCorrectionReasonCode, string>
> = {
  shortfall_not_declared: "Manque non déclaré au départ",
  other: "Autre",
};

/**
 * Ce qui est vraiment parti, article par article : des pièces, ou des grammes
 * pour un article au poids. Un article ne s'y dit qu'une fois ; que chaque
 * article de la commande y soit, le domaine le juge.
 */
export const deliveredQuantitiesSchema = z
  .array(z.strictObject({ sku: z.string().min(1), quantity: z.number().int().min(0) }))
  .min(1)
  .refine((lines) => new Set(lines.map((line) => line.sku)).size === lines.length, {
    message: "Un article ne se dit qu'une fois dans le livré.",
  });
export type DeliveredQuantitiesPayload = z.infer<typeof deliveredQuantitiesSchema>;

/**
 * **Ce que l'auteur a vu** : le montant facturable du bon remis, et celui du
 * bon corrigé, en centimes. Le geste exige de les retrouver avant d'écrire.
 */
export const deliveredCorrectionSeenSchema = z.strictObject({
  billableBeforeCents: z.number().int(),
  billableAfterCents: z.number().int(),
});
export type DeliveredCorrectionSeenView = z.infer<typeof deliveredCorrectionSeenSchema>;

/**
 * `POST admin/accounting/adjustments/orders/:orderId/delivered-correction/preview`
 * — une lecture en POST : le livré est dans le corps. Rien n'est écrit.
 */
export const previewDeliveredCorrectionPayloadSchema = z.strictObject({
  departing: deliveredQuantitiesSchema,
});
export type PreviewDeliveredCorrectionPayload = z.infer<
  typeof previewDeliveredCorrectionPayloadSchema
>;

/** Une ligne du bon, remise puis corrigée. Des grammes si `saleUnit = weight`. */
export interface DeliveredCorrectionLineView {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: "piece" | "weight";
  readonly quantityBefore: number;
  readonly quantityAfter: number;
  readonly lineTotalBeforeCents: number;
  readonly lineTotalAfterCents: number;
}

/**
 * Les régimes d'une commande qui se corrige **sans argent** : offerte, ou
 * interne (un de nos restaurants). Son bon reste à zéro ; ce qui change est ce
 * qu'elle vaut.
 */
export type WithoutMoneyRegime = Extract<SettlementRegime, "offered" | "in_house">;

/**
 * Ce que vaut, TTC en centimes, le bon d'une commande offerte ou interne, remis
 * puis corrigé — au même calcul des deux côtés : le livré recomposé, avant
 * l'offre.
 */
export interface DeliveredCorrectionValueChangeView {
  readonly regime: WithoutMoneyRegime;
  readonly valueBeforeCents: number;
  readonly valueAfterCents: number;
}

/** L'aperçu : le bon remis et le bon corrigé ligne à ligne, les deux totaux — ou le refus. */
export type DeliveredCorrectionPreviewView =
  | {
      readonly kind: "correctable";
      readonly seen: DeliveredCorrectionSeenView;
      readonly noteNumber: string;
      readonly lines: readonly DeliveredCorrectionLineView[];
      /**
       * Une commande offerte ou interne : sans argent, `seen` dit zéro des deux
       * côtés et la valeur est ici. Absent pour une commande qui paie — et
       * d'un serveur plus ancien.
       */
      readonly withoutMoney?: DeliveredCorrectionValueChangeView;
    }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/**
 * `POST admin/accounting/adjustments/orders/:orderId/delivered-correction/proposal`
 * — « Corriger le livré », une fois par intention (`Idempotency-Key`). Rien
 * n'est corrigé : la proposition attend la validation d'une autre personne.
 *
 * `seen` est celui que l'aperçu a montré : le serveur refait l'aperçu et
 * refuse s'il diffère. Réponse `201` : `CreatedIdResponse` — l'id de la
 * proposition.
 */
export const proposeDeliveredCorrectionPayloadSchema = z.strictObject({
  departing: deliveredQuantitiesSchema,
  reasonCode: z.enum(DELIVERED_CORRECTION_REASON_CODES),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
  seen: deliveredCorrectionSeenSchema,
  /** Le brouillon d'où vient la saisie ; absent, une proposition sans brouillon. */
  draft: proposalDraftReferenceSchema.optional(),
});
export type ProposeDeliveredCorrectionPayload = z.infer<
  typeof proposeDeliveredCorrectionPayloadSchema
>;

/** Ce que propose un livré corrigé : ce qui est vraiment parti, et `seen`. */
export interface DeliveredCorrectionActView {
  readonly gesture: "delivered_correction";
  readonly departing: readonly { readonly sku: string; readonly quantity: number }[];
  readonly seen: DeliveredCorrectionSeenView;
}
