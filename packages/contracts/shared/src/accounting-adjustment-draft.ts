import { z } from "zod";

import type { AdjustmentProposalGesture } from "./accounting-adjustment-proposal.js";

/**
 * **Le brouillon d'un rattrapage à articles**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) :
 * la saisie en cours d'un geste, rangée au serveur et partagée par l'équipe —
 * un brouillon ouvert par commande ET par geste. Il ne bloque rien, la facture
 * ne le lit pas ; « Proposer » le passe « proposé ».
 *
 * Chaque geste a sa route (`…/substitution/draft`,
 * `…/delivered-correction/draft`, `…/supplement/draft`) et son schéma souple ;
 * les réponses ont la même forme pour tous. Lire, enregistrer et abandonner :
 * `b2b_accounting_adjustments:write`.
 */

/**
 * Les gestes qui ont un brouillon : ceux qui portent des articles. Les valeurs
 * sont celles des propositions. 🔴 Valeurs écrites en base (CHECK
 * `accounting_adjustment_draft_gesture_known`).
 */
export const ADJUSTMENT_DRAFT_GESTURES = [
  "delivered_correction",
  "supplement",
  "substitution",
  "delivered_review",
] as const satisfies readonly AdjustmentProposalGesture[];
export type AdjustmentDraftGesture = (typeof ADJUSTMENT_DRAFT_GESTURES)[number];

/** Un SKU saisi : absent tant qu'il n'est pas choisi, jamais vide. */
export const adjustmentDraftSkuSchema = z.string().trim().min(1);

/** La révision lue, que l'enregistrement renvoie : `0`, aucun brouillon lu. */
export const adjustmentDraftRevisionSchema = z.number().int().min(0);

/**
 * **Le brouillon d'où vient une proposition**, et la révision lue : il passe
 * « proposé » avec elle, une révision dépassée refuse, et un brouillon d'un
 * autre geste aussi. Facultatif sur chaque route de proposition à articles :
 * absent, c'est une proposition sans brouillon.
 */
export const proposalDraftReferenceSchema = z.strictObject({
  id: z.string().trim().min(1),
  revision: z.number().int().min(1),
});
export type ProposalDraftReference = z.infer<typeof proposalDraftReferenceSchema>;

/** Le brouillon enregistré : son id, et la révision à renvoyer au prochain enregistrement. */
export interface AdjustmentDraftSavedView {
  readonly id: string;
  readonly revision: number;
}

/** Le brouillon vivant d'une commande pour un geste, servi avec sa saisie `P`. */
export interface AdjustmentDraftView<P> {
  readonly id: string;
  readonly revision: number;
  readonly payload: P;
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
 * `GET …/orders/:orderId/<geste>/draft` — le brouillon vivant du geste
 * (ouvert, sur une commande pas encore engagée), ou `null`.
 */
export interface AdjustmentDraftResponse<P> {
  readonly draft: AdjustmentDraftView<P> | null;
}
