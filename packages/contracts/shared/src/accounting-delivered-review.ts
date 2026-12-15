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
import { SUBSTITUTION_PRICINGS } from "./accounting-substitution.js";
import type { DeliveredReviewFiguresView } from "./accounting-delivered-review-figures.js";
import {
  DELIVERED_REVIEW_REASON_CODES,
  type DeliveredReviewReasonCode,
} from "./accounting-delivered-review-reasons.js";
import { orderSaleUnitSchema } from "./order.js";
import {
  deliveredReviewGestureSchema,
  deliveredReviewMovedGestureOrderSchema,
  deliveredReviewNoteGesturesSeenSchema,
  type DeliveredReviewGesturePayload,
} from "./accounting-delivered-review-gestures.js";

export * from "./accounting-delivered-review-reasons.js";
export * from "./accounting-delivered-review-gestures.js";
export type * from "./accounting-delivered-review-state.js";

/**
 * **« Revoir le bon remis »**, le geste composé
 * (`documentation/comptabilite/facturation/plan-revoir-le-bon-remis.md`, §§ 2.6
 * à 2.10) : en une seule proposition, le livré corrigé, des articles
 * remplacés et des articles en plus. D'abord la correction du livré, puis les
 * remplacements mesurés sur le bon déjà corrigé ; le bon remis prend UNE
 * nouvelle version, et UN complément porte les remplaçants et les articles en
 * plus. Cinquième geste de la validation à deux.
 *
 * Lire l'aperçu : `b2b_accounting_adjustments:read` ; proposer :
 * `b2b_accounting_adjustments:write`.
 */

/**
 * Le motif propre d'une ligne. Absent ou `null`, la ligne porte le motif commun de la
 * proposition. « Autre » sans texte : le domaine le refuse en nommant la
 * ligne.
 */
export const deliveredReviewLineReasonSchema = z.strictObject({
  code: z.enum(DELIVERED_REVIEW_REASON_CODES),
  text: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
});
export type DeliveredReviewLineReasonPayload = z.infer<typeof deliveredReviewLineReasonSchema>;

/** Le livré corrigé d'un article : ce qui est vraiment parti, jamais au-delà du commandé. */
export const deliveredReviewCorrectionSchema = z.strictObject({
  sku: z.string().trim().min(1),
  delivered: z.number().int().min(0),
  reason: deliveredReviewLineReasonSchema.nullable().default(null),
});
export type DeliveredReviewCorrectionPayload = z.infer<typeof deliveredReviewCorrectionSchema>;

/**
 * Le prix des remplaçants d'une revue : ceux d'un remplacement, et
 * `offered`, que le domaine refuse avec sa phrase : un remplaçant s'offre par
 * un remplacement « au prix du remplaçant » suivi d'un geste commercial.
 */
export const DELIVERED_REVIEW_PRICINGS = [...SUBSTITUTION_PRICINGS, "offered"] as const;
export type DeliveredReviewPricing = (typeof DELIVERED_REVIEW_PRICINGS)[number];

/**
 * Un remplacement, mesuré sur le bon déjà corrigé. L'article d'origine est
 * **repris** (`originalKept: false`, le défaut) : le bon le perd, le
 * remplaçant entre par le complément. Il est **laissé au client**
 * (`originalKept: true`) : le bon le garde, et le remplaçant entre par le
 * complément au prix du remplaçant, comme un article en plus. Le remplacé se
 * dit dans l'unité de sa ligne ; le remplaçant, en pièces sauf mention.
 *
 * Pour un repris, l'équipe dit le livré de l'article d'origine (sa
 * correction) : le serveur DÉDUIT les manquants, `commandé − livré`.
 * `replacedQuantity` dit combien de ces manquants sont remplacés : absent ou
 * `null`, tous ; dit, de 1 à tous — le reste est non livré. Pour un laissé,
 * absent : le livré de l'article.
 */
export const deliveredReviewReplacementSchema = z.strictObject({
  replacedSku: z.string().trim().min(1),
  replacedQuantity: z.number().int().min(1).nullable().default(null),
  replacementSku: z.string().trim().min(1),
  replacementQuantity: z.number().int().min(1),
  replacementSaleUnit: orderSaleUnitSchema.default("piece"),
  originalKept: z.boolean().default(false),
  /**
   * Le prix de CE remplacement ; `null` : celui de la revue
   * (`replacementPricing`). « Au prix d'origine » ne vaut que pour un repris.
   */
  pricing: z.enum(SUBSTITUTION_PRICINGS).nullable().default(null),
  reason: deliveredReviewLineReasonSchema.nullable().default(null),
});
export type DeliveredReviewReplacementPayload = z.infer<typeof deliveredReviewReplacementSchema>;

/** Un article parti en plus, au jour de la passation, au palier de sa quantité livrée totale. */
export const deliveredReviewExtraSchema = z.strictObject({
  sku: z.string().trim().min(1),
  quantity: z.number().int().min(1),
  saleUnit: orderSaleUnitSchema.default("piece"),
  reason: deliveredReviewLineReasonSchema.nullable().default(null),
});
export type DeliveredReviewExtraPayload = z.infer<typeof deliveredReviewExtraSchema>;

/** Les trois anciens gestes du livré, un brouillon ouvert au plus chacun. */
export const DELIVERED_REVIEW_TAKEN_OVER_MAX = 3;

/** Au-delà, la saisie n'est plus une revue d'un bon : une borne du `jsonb` rangé. */
export const DELIVERED_REVIEW_LINES_MAX = 50;

/** Les compléments « geste commercial » ramenés en une fois, au plus. */
export const DELIVERED_REVIEW_MOVED_ORDERS_MAX = 20;

/**
 * **Les écarts au bon remis** : le livré, les remplacements, les articles en
 * plus, l'état voulu des gestes commerciaux, les compléments à ramener, et le
 * prix par défaut des remplaçants — pour ceux qui n'en portent pas (le domaine
 * le juge). Au moins un écart.
 *
 * Les champs des gestes sont facultatifs SANS défaut : absents, une revue se
 * range, s'empreinte et se rejoue comme avant eux.
 */
export const deliveredReviewInputSchema = z.strictObject({
  corrections: z.array(deliveredReviewCorrectionSchema).max(DELIVERED_REVIEW_LINES_MAX).default([]),
  replacements: z
    .array(deliveredReviewReplacementSchema)
    .max(DELIVERED_REVIEW_LINES_MAX)
    .default([]),
  extras: z.array(deliveredReviewExtraSchema).max(DELIVERED_REVIEW_LINES_MAX).default([]),
  /**
   * **L'état VOULU des gestes du bon, en entier** — plusieurs par article.
   * Absent : les gestes en place restent. `[]` : tous se retirent. Renvoyer
   * l'état en place ne touche pas le bon.
   */
  noteGestures: z
    .array(deliveredReviewGestureSchema)
    .max(DELIVERED_REVIEW_LINES_MAX)
    .exactOptional(),
  /**
   * Les compléments « geste commercial » de la commande à ramener sur ce bon,
   * par identifiant. Sans `noteGestures`, leurs gestes s'ajoutent à ceux du
   * bon ; avec, `noteGestures` dit l'état final, les leurs compris. Leurs
   * articles reviennent au livré, sauf livré dit dans `corrections`.
   */
  movedGestureOrders: z
    .array(z.string().trim().min(1))
    .max(DELIVERED_REVIEW_MOVED_ORDERS_MAX)
    .exactOptional(),
  /**
   * @deprecated Voulait dire « ajoute un complément ». Lu pour une page ou une
   * proposition d'avant `noteGestures`, et toujours refusé par le domaine.
   */
  gestures: z.array(deliveredReviewGestureSchema).max(DELIVERED_REVIEW_LINES_MAX).exactOptional(),
  replacementPricing: z.enum(DELIVERED_REVIEW_PRICINGS).nullable().default(null),
});
export type DeliveredReviewInputPayload = z.infer<typeof deliveredReviewInputSchema>;

/**
 * **Ce que l'auteur a vu** : les deux totaux du bon remis (`null` : le bon
 * ne change pas, seuls des articles en plus), ceux du complément et ses prix
 * unitaires (`null` : aucun complément), la remise qui ramène les remplaçants
 * au prix commandé (HT, 0 sans elle), et le prix choisi. Le geste exige de
 * les retrouver avant d'écrire.
 */
export const deliveredReviewSeenSchema = z.strictObject({
  correction: deliveredCorrectionSeenSchema.nullable(),
  supplement: deliveredSupplementSeenSchema.nullable(),
  /**
   * Le second complément — les articles en plus, à part quand les remplaçants
   * sont ramenés au prix d'origine. `null` : un seul complément, ou aucun.
   */
  extrasSupplement: deliveredSupplementSeenSchema.nullable().default(null),
  /** Le complément des gestes d'une proposition d'avant `noteGestures` ; `null` depuis. */
  gestureSupplement: deliveredSupplementSeenSchema.nullable().default(null),
  /**
   * Les gestes du bon avant et après. Absent : le bon ne change pas, ou n'en
   * porte aucun des deux côtés.
   */
  noteGestures: deliveredReviewNoteGesturesSeenSchema.exactOptional(),
  /** Les compléments ramenés sur le bon, chacun avec ce qu'il facturait. Absent : aucun. */
  movedGestureOrders: z.array(deliveredReviewMovedGestureOrderSchema).exactOptional(),
  ceilingCents: z.number().int().min(0),
  replacementPricing: z.enum(SUBSTITUTION_PRICINGS).nullable(),
});
export type DeliveredReviewSeenView = z.infer<typeof deliveredReviewSeenSchema>;

/**
 * `POST admin/accounting/adjustments/orders/:orderId/delivered-review/preview`
 * — une lecture en POST : les écarts sont dans le corps. Rien n'est écrit.
 */
export const previewDeliveredReviewPayloadSchema = deliveredReviewInputSchema;
export type PreviewDeliveredReviewPayload = z.infer<typeof previewDeliveredReviewPayloadSchema>;

/**
 * L'aperçu : le bon remis ligne à ligne avant et après, le complément au prix
 * de la passation, la remise de plafond, et ce que le client paie avant et
 * après (le bon et le complément, TTC) — ou le refus.
 */
export type DeliveredReviewPreviewView =
  | {
      readonly kind: "possible";
      readonly seen: DeliveredReviewSeenView;
      readonly noteNumber: string;
      /** Le bon remis ligne à ligne ; vide quand seul un article en plus s'ajoute. */
      readonly correctionLines: readonly DeliveredCorrectionLineView[];
      /** Le jour de réception de la commande, `AAAA-MM-JJ` : celui du complément ; `null` s'il n'est pas lu. */
      readonly receivedOn: string | null;
      /** ISO — l'instant du prix du complément ; `null` sans complément. */
      readonly pricedAsOf: string | null;
      /** `true` : aucun tarif au jour de la commande, le complément est au prix d'aujourd'hui. */
      readonly pricedToday: boolean;
      readonly supplementLines: readonly DeliveredSupplementLineView[];
      /** Les remises du complément, plafond compris, en centimes HT. */
      readonly discountCents: number;
      /** Le bon remis, TTC, avant le geste — et les compléments ramenés, s'il y en a. */
      readonly totalBeforeCents: number;
      /** Le bon remis corrigé et le complément, TTC, après le geste. */
      readonly totalAfterCents: number;
      /** Une commande offerte ou interne dont le bon change : ce qu'elle vaut avant et après. */
      readonly withoutMoney?: DeliveredCorrectionValueChangeView;
      /**
       * Les chiffres HT de la revue — avant, après, l'écart, ligne par ligne
       * et la synthèse. Absent d'un serveur plus ancien.
       */
      readonly figures?: DeliveredReviewFiguresView;
    }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/**
 * `POST admin/accounting/adjustments/orders/:orderId/delivered-review/proposal`
 * — « Revoir le bon remis », une fois par intention (`Idempotency-Key`). Le
 * motif commun (`reasonCode`, `reason`) vaut pour toute ligne qui n'a pas le
 * sien. Validation à quatre yeux éteinte, la proposition s'applique aussitôt.
 * Réponse `201` : `AdjustmentProposalOutcomeView`.
 */
export const proposeDeliveredReviewPayloadSchema = deliveredReviewInputSchema.extend({
  reasonCode: z.enum(DELIVERED_REVIEW_REASON_CODES),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
  seen: deliveredReviewSeenSchema,
  draft: proposalDraftReferenceSchema.optional(),
  /**
   * Les brouillons des anciens gestes du livré que la revue a repris, chacun
   * à la révision lue : ils se closent avec la proposition. Un collègue qui
   * en a modifié un depuis fait refuser (409).
   */
  takenOverDrafts: z
    .array(proposalDraftReferenceSchema)
    .max(DELIVERED_REVIEW_TAKEN_OVER_MAX)
    .default([]),
});
export type ProposeDeliveredReviewPayload = z.infer<typeof proposeDeliveredReviewPayloadSchema>;

/** Ce que propose une revue du bon remis : ses écarts, tels que rangés, et `seen`. */
export interface DeliveredReviewActView {
  readonly gesture: "delivered_review";
  readonly corrections: readonly DeliveredReviewCorrectionPayload[];
  readonly replacements: readonly DeliveredReviewReplacementPayload[];
  readonly extras: readonly DeliveredReviewExtraPayload[];
  /** L'état voulu des gestes du bon, vide compris ; absent : ceux en place restent. */
  readonly noteGestures?: readonly DeliveredReviewGesturePayload[];
  /** Les compléments « geste » ramenés sur le bon ; `seen` les nomme. */
  readonly movedGestureOrders?: readonly string[];
  /** Une proposition d'avant `noteGestures` ; elle ne s'applique plus. */
  readonly gestures?: readonly DeliveredReviewGesturePayload[];
  readonly replacementPricing: DeliveredReviewInputPayload["replacementPricing"];
  readonly seen: DeliveredReviewSeenView;
}

/**
 * La part d'une ligne à laquelle un motif propre s'attache, dans la trace et
 * au journal (`lineReasons`).
 */
export const DELIVERED_REVIEW_LINE_PARTS = ["correction", "replacement", "extra"] as const;
export type DeliveredReviewLinePart = (typeof DELIVERED_REVIEW_LINE_PARTS)[number];

/** Un motif propre, tel que la trace et le journal le gardent. */
export interface DeliveredReviewLineReasonView {
  readonly part: DeliveredReviewLinePart;
  readonly sku: string;
  readonly reasonCode: DeliveredReviewReasonCode;
  /** « Libellé — texte ». */
  readonly reason: string;
}

/**
 * Un remplacement dont l'article d'origine est laissé au client, tel que le
 * journal le garde (`keptOriginals`) : le complément porte le remplaçant, le
 * bon d'origine n'a pas changé. Se lit « En remplacement de N × X, laissé au
 * client ».
 */
export interface DeliveredReviewKeptOriginalView {
  readonly replacedSku: string;
  readonly replacedQuantity: number;
  readonly replacementSku: string;
  readonly replacementQuantity: number;
}
