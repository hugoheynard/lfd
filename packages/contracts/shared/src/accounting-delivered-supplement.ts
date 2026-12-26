import { z } from "zod";

import { ADJUSTMENT_REASON_TEXT_MAX } from "./accounting-adjustment.js";
import { proposalDraftReferenceSchema } from "./accounting-adjustment-draft.js";
import type { WithoutMoneyRegime } from "./accounting-delivered-correction.js";
import { orderSaleUnitSchema } from "./order.js";

/**
 * **Le complément constaté après coup** (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md` révisé par le § 36) : un article livré en plus, jamais saisi. L'équipe
 * propose ce qui est parti en plus ; une autre personne valide ; une petite
 * commande à part naît remise le jour de la commande d'origine, au prix de la
 * passation de l'origine, sans frais de port, et part sur la même facture.
 * Troisième geste de la validation à deux.
 *
 * Lire l'aperçu : `b2b_accounting_adjustments:read` ; proposer :
 * `b2b_accounting_adjustments:write`.
 */

/**
 * Pourquoi l'article en plus n'a pas été saisi — une liste fermée, que le
 * taux de commandes sans rattrapage détaille. `other` exige un texte.
 * 🔴 Valeurs écrites en base (CHECK de la proposition, de la trace et du lien).
 */
export const DELIVERED_SUPPLEMENT_REASON_CODES = ["surplus_not_declared", "other"] as const;
export type DeliveredSupplementReasonCode = (typeof DELIVERED_SUPPLEMENT_REASON_CODES)[number];

/** Les libellés des motifs : la trace, le lien et la cloche les écrivent en toutes lettres. */
export const DELIVERED_SUPPLEMENT_REASON_LABELS: Readonly<
  Record<DeliveredSupplementReasonCode, string>
> = {
  surplus_not_declared: "Article en plus non saisi",
  other: "Autre",
};

/**
 * Au-delà, la saisie n'est plus un complément constaté : la borne de la route
 * de proposition et du brouillon. Le schéma des lignes ne la porte pas — il
 * relit aussi les propositions rangées, qui restent lisibles.
 */
export const SUPPLEMENT_DRAFT_LINES_MAX = 50;

/**
 * Ce qui est parti en plus, article par article : des pièces, ou des grammes
 * pour un article au poids (`saleUnit`, `piece` s'il n'est pas dit). Un article ne s'y dit qu'une fois, en quantité
 * strictement positive ; sans option (hors v1) — la forme stricte refuse
 * `optionChoices`.
 */
export const supplementLinesSchema = z
  .array(
    z.strictObject({
      sku: z.string().trim().min(1),
      quantity: z.number().int().min(1),
      saleUnit: orderSaleUnitSchema.default("piece"),
    }),
  )
  .min(1)
  .refine((lines) => new Set(lines.map((line) => line.sku)).size === lines.length, {
    message: "Un article ne se dit qu'une fois dans le complément.",
  });
export type SupplementLinesPayload = z.infer<typeof supplementLinesSchema>;

/**
 * **Ce que l'auteur a vu** : les deux totaux du complément, en centimes, et le
 * prix unitaire de chaque article, en millicentimes, 0 pour un article tout offert. Le geste exige de les
 * retrouver avant d'écrire : une fenêtre de mercuriale corrigée après coup,
 * ou une origine qui a changé, refusent.
 */
export const deliveredSupplementSeenSchema = z.strictObject({
  totalHtCents: z.number().int(),
  totalCents: z.number().int(),
  unitPrices: z.array(
    z.strictObject({ sku: z.string().min(1), unitPriceMillicents: z.number().int() }),
  ),
});
export type DeliveredSupplementSeenView = z.infer<typeof deliveredSupplementSeenSchema>;

/**
 * `POST admin/accounting/adjustments/orders/:orderId/supplement/preview` — une
 * lecture en POST : les articles sont dans le corps. Rien n'est écrit.
 */
export const previewDeliveredSupplementPayloadSchema = z.strictObject({
  lines: supplementLinesSchema,
});
export type PreviewDeliveredSupplementPayload = z.infer<
  typeof previewDeliveredSupplementPayloadSchema
>;

/** Une ligne du complément, au prix de la passation de l'origine. Des grammes au poids. */
export interface DeliveredSupplementLineView {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: "piece" | "weight";
  readonly quantity: number;
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  readonly lineTotalCents: number;
  /**
   * Des pièces offertes, à 0 € : elles remplacent des pièces offertes. Un article payé et
   * offert a deux lignes. Absent : le client paie.
   */
  readonly gift?: true;
}

/** Ce que vaut un complément offert ou interne, TTC en centimes. */
export interface DeliveredSupplementValueView {
  readonly regime: WithoutMoneyRegime;
  readonly valueCents: number;
}

/**
 * L'aperçu : la commande d'origine, le jour où le complément sera remis,
 * l'instant dont il prend le prix (la passation de l'origine), ses lignes et
 * ses totaux — sans frais de port — ou le refus.
 */
export type DeliveredSupplementPreviewView =
  | {
      readonly kind: "possible";
      readonly seen: DeliveredSupplementSeenView;
      readonly originOrderNumber: string;
      /** Le jour de réception de l'origine, `AAAA-MM-JJ` : celui du complément. */
      readonly receivedOn: string;
      /** L'instant de la passation de l'origine, ISO : celui de son prix. */
      readonly pricedAsOf: string;
      /**
       * `true` : aucun tarif n'existait au jour de la commande d'origine pour
       * un article, et le complément est au prix d'aujourd'hui (Hugo,
       * 2026-11-30). Facultatif : un serveur plus ancien ne le sert pas.
       */
      readonly pricedToday?: boolean;
      readonly lines: readonly DeliveredSupplementLineView[];
      /** Les remises de panier de l'origine, rejouées, en centimes HT. */
      readonly discountCents: number;
      /**
       * L'origine est offerte ou interne : le complément l'est aussi, ses
       * totaux disent zéro et sa valeur, TTC en centimes, est ici. Absent pour
       * un complément qui se paie — et d'un serveur plus ancien.
       */
      readonly withoutMoney?: DeliveredSupplementValueView;
    }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/**
 * `POST admin/accounting/adjustments/orders/:orderId/supplement/proposal` —
 * « Un article en plus », une fois par intention (`Idempotency-Key`). Rien
 * n'est écrit sur la commande : la proposition attend la validation d'une
 * autre personne.
 *
 * `seen` est celui que l'aperçu a montré : le serveur refait l'aperçu et
 * refuse s'il diffère. Réponse `201` : `CreatedIdResponse` — l'id de la
 * proposition.
 */
export const proposeDeliveredSupplementPayloadSchema = z.strictObject({
  lines: supplementLinesSchema.max(SUPPLEMENT_DRAFT_LINES_MAX),
  reasonCode: z.enum(DELIVERED_SUPPLEMENT_REASON_CODES),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
  seen: deliveredSupplementSeenSchema,
  /** Le brouillon d'où vient la saisie ; absent, une proposition sans brouillon. */
  draft: proposalDraftReferenceSchema.optional(),
});
export type ProposeDeliveredSupplementPayload = z.infer<
  typeof proposeDeliveredSupplementPayloadSchema
>;

/** Ce que propose un complément : les articles en plus, et `seen`. */
export interface DeliveredSupplementActView {
  readonly gesture: "supplement";
  readonly lines: readonly {
    readonly sku: string;
    readonly quantity: number;
    readonly saleUnit: "piece" | "weight";
  }[];
  readonly seen: DeliveredSupplementSeenView;
}
