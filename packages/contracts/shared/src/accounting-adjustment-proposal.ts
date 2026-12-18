import { z } from "zod";

import { ADJUSTMENT_REASON_TEXT_MAX } from "./accounting-adjustment.js";
import type {
  DeliveredCorrectionActView,
  WithoutMoneyRegime,
} from "./accounting-delivered-correction.js";
import type { DeliveredSupplementActView } from "./accounting-delivered-supplement.js";
import type { AdjustmentDraftGesture } from "./accounting-adjustment-draft.js";
import type { DeliveredReviewActView } from "./accounting-delivered-review.js";
import type { SubstitutionActView } from "./accounting-substitution.js";
import {
  OBSERVED_CANCELLATION_CAUSES,
  type ObservedCancellationCause,
  type ObservedCancellationGoods,
  type ObservedCancellationWorkshopStage,
} from "./observed-cancellation.values.js";

/**
 * **La validation à deux des rattrapages d'argent**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : une personne propose, une autre valide, et l'effet n'a
 * lieu qu'à la validation. Cinq gestes : l'annulation constatée, le livré
 * corrigé (§§ 33 et 34, `accounting-delivered-correction.ts`), le complément
 * constaté après coup (§§ 35 et 36, `accounting-delivered-supplement.ts`), le
 * remplacement d'un article (§ 35, partie 7, `accounting-substitution.ts`), et
 * « Revoir le bon remis », qui compose les trois derniers
 * (`accounting-delivered-review.ts`).
 *
 * Lire et proposer : `b2b_accounting_adjustments` ; valider et refuser :
 * `b2b_accounting_adjustments_approval:write` ; valider sa propre
 * proposition demande en plus `b2b_accounting_adjustments_self_approval:write`.
 */

/**
 * Le sort d'une proposition. 🔴 Valeurs écrites en base
 * (`accounting_adjustment_proposal.status`, CHECK) : irréversibles.
 *
 * - `pending` — en attente de validation : la facture du client est retenue ;
 * - `executing` — une validation est en cours chez le propriétaire du geste ;
 * - `approved` — validée, le geste a eu lieu, la trace est écrite ;
 * - `rejected` — refusée, avec une note ; rien n'a changé ;
 * - `withdrawn` — retirée par son auteur ; rien n'a changé ;
 * - `failed` — le propriétaire a refusé le geste à la validation.
 */
export const ADJUSTMENT_PROPOSAL_STATUSES = [
  "pending",
  "executing",
  "approved",
  "rejected",
  "withdrawn",
  "failed",
] as const;
export type AdjustmentProposalStatus = (typeof ADJUSTMENT_PROPOSAL_STATUSES)[number];

/** Les gestes qui passent par la validation. 🔴 Valeurs écrites en base (CHECK). */
export const ADJUSTMENT_PROPOSAL_GESTURES = [
  "observed_cancellation",
  "delivered_correction",
  "supplement",
  "substitution",
  "delivered_review",
] as const;
export type AdjustmentProposalGesture = (typeof ADJUSTMENT_PROPOSAL_GESTURES)[number];

/**
 * Le motif d'une annulation constatée est sa cause : la trace et le taux la
 * détaillent comme le motif des autres rattrapages. Le texte libre la suit.
 */
export const OBSERVED_CANCELLATION_CAUSE_LABELS: Readonly<
  Record<ObservedCancellationCause, string>
> = {
  not_delivered_by_us: "Ni livrée ni remise par nous",
  customer_absent: "Client absent",
  duplicate: "Doublon d'une autre commande",
  other: "Autre",
};

/**
 * Les régimes d'argent sous lesquels une annulation se lit (règle de
 * l'annulation) ; `shop_till_prepaid` : prépayée à la caisse de la boutique,
 * remboursée à la caisse, rien chez nous.
 */
export const OBSERVED_CANCELLATION_REGIMES = [
  "free",
  "due",
  "account",
  "paid",
  "shop_till_prepaid",
] as const;
export type ObservedCancellationRegime = (typeof OBSERVED_CANCELLATION_REGIMES)[number];

/**
 * **Ce que l'auteur a vu** : le régime, le total et ce qui a été encaissé par
 * carte, en centimes. Le geste exige de le retrouver avant d'écrire.
 */
export const observedCancellationSeenSchema = z.strictObject({
  regime: z.enum(OBSERVED_CANCELLATION_REGIMES),
  totalCents: z.number().int().min(0),
  capturedCents: z.number().int().min(0),
});
export type ObservedCancellationSeenView = z.infer<typeof observedCancellationSeenSchema>;

/**
 * `GET admin/accounting/adjustments/orders/:orderId/observed-cancellation/preview?cause=&keptOrderId=`
 * — sous `b2b_accounting_adjustments:read`. La commande gardée ne se donne
 * que pour un doublon ; le domaine refuse son absence ou sa présence à tort.
 */
export const observedCancellationPreviewQuerySchema = z.object({
  cause: z.enum(OBSERVED_CANCELLATION_CAUSES),
  keptOrderId: z.string().min(1).optional(),
});
export type ObservedCancellationPreviewQuery = z.infer<
  typeof observedCancellationPreviewQuerySchema
>;

/**
 * L'aperçu d'une annulation constatée : ce que le geste ferait, ou le refus
 * qu'il dirait. `workshopStage`, `packedAt` et `goods` sont informatifs, hors
 * de `seen` : jusqu'où la commande est allée dans les ateliers, et ce que
 * deviendrait sa marchandise si elle était validée aujourd'hui.
 */
export type ObservedCancellationPreviewView =
  | {
      readonly kind: "closable";
      readonly seen: ObservedCancellationSeenView;
      /** Ce que la carte se verra rendre, informatif : jamais comparé. */
      readonly refundCents: number;
      /** Au compte : la ligne d'encaissement sera fermée. */
      readonly closesCollection: boolean;
      readonly carriesVoucher: boolean;
      readonly workshopStage: ObservedCancellationWorkshopStage;
      /** ISO — la fermeture de la feuille de colisage ; `null` hors de `packed`. */
      readonly packedAt: string | null;
      readonly goods: ObservedCancellationGoods;
    }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/**
 * `POST admin/accounting/adjustments/orders/:orderId/observed-cancellation/proposal`
 * — « Constater l'annulation », sous `b2b_accounting_adjustments:write`, une
 * fois par intention (`Idempotency-Key`). Rien n'est annulé : la proposition
 * attend la validation d'une autre personne.
 *
 * `seen` est celui que l'aperçu a montré : le serveur refait l'aperçu et
 * refuse s'il diffère. Réponse `201` : `CreatedIdResponse` — l'id de la
 * proposition.
 */
export const proposeObservedCancellationPayloadSchema = z.strictObject({
  cause: z.enum(OBSERVED_CANCELLATION_CAUSES),
  keptOrderId: z.string().min(1).nullable().default(null),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
  /** « Prévenir le client par e-mail » — décochée par défaut. */
  notifyCustomer: z.boolean().default(false),
  seen: observedCancellationSeenSchema,
});
export type ProposeObservedCancellationPayload = z.infer<
  typeof proposeObservedCancellationPayloadSchema
>;

/** La note d'un refus tient en ces caractères. */
export const ADJUSTMENT_PROPOSAL_NOTE_MAX = 500;

/**
 * `POST admin/accounting/adjustments/proposals/:id/rejection` — sous
 * `b2b_accounting_adjustments_approval:write`. La note est obligatoire : le
 * domaine refuse une note vide.
 */
export const rejectAdjustmentProposalPayloadSchema = z.strictObject({
  note: z.string().max(ADJUSTMENT_PROPOSAL_NOTE_MAX),
});
export type RejectAdjustmentProposalPayload = z.infer<typeof rejectAdjustmentProposalPayloadSchema>;

/**
 * Ce que le geste a rendu à sa validation, plat : rien pour une annulation
 * constatée ; la commande créée pour un complément.
 */
export type AdjustmentGestureResultView = Readonly<Record<string, string | boolean | null>>;

/**
 * Réponse de `POST admin/accounting/adjustments/proposals/:id/approval` :
 * l'id de la trace écrite, si la proposition l'était déjà — un second
 * validateur arrivé après le premier lit « déjà validée », sans erreur —, et
 * ce que le geste a rendu.
 */
export interface AdjustmentProposalApprovalView {
  readonly adjustmentId: string;
  readonly alreadyApproved: boolean;
  readonly result: AdjustmentGestureResultView;
}

/**
 * Réponse d'un geste d'argent (`POST …/proposal`) : `id` reste celui de la
 * proposition, comme avant. `applied` dit ce qui s'est passé : la validation
 * à quatre yeux éteinte, le geste a été appliqué par son auteur et
 * `approval` dit sa validation ; allumée, il attend une autre personne et
 * `approval` vaut `null`.
 */
export interface AdjustmentProposalOutcomeView {
  readonly id: string;
  readonly applied: boolean;
  readonly approval: AdjustmentProposalApprovalView | null;
}

export const ADJUSTMENT_PROPOSALS_MAX_PAGE_SIZE = 100;
export const ADJUSTMENT_PROPOSALS_DEFAULT_PAGE_SIZE = 50;

/**
 * `GET admin/accounting/adjustments/proposals?status=&mine=&page=&pageSize=`
 * — sous `b2b_accounting_adjustments:read`. `mine=true` : les propositions de
 * l'appelant (« Mes propositions »). Une taille au-delà du plafond est un
 * refus, pas une page ramenée au plafond.
 */
export const adjustmentProposalsQuerySchema = z.object({
  status: z.enum(ADJUSTMENT_PROPOSAL_STATUSES).optional(),
  mine: z.enum(["true", "false"]).default("false"),
  /**
   * Le client cherché : chaque proposition dont le payeur (nom lu au commerce)
   * le contient, sans casse ni accent. Le total suit la recherche.
   */
  q: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(ADJUSTMENT_PROPOSALS_MAX_PAGE_SIZE)
    .default(ADJUSTMENT_PROPOSALS_DEFAULT_PAGE_SIZE),
});
export type AdjustmentProposalsQuery = z.infer<typeof adjustmentProposalsQuerySchema>;

/**
 * Ce que propose une annulation constatée : la cause, la commande gardée, le
 * silence, et `seen` — avec, informatifs et figés à la proposition, jusqu'où
 * la commande était allée dans les ateliers et ce que l'aperçu disait de sa
 * marchandise. Ceux-là ne sont jamais comparés : la validation relit tout.
 */
export interface ObservedCancellationActView {
  readonly gesture: "observed_cancellation";
  readonly cause: ObservedCancellationCause;
  readonly keptOrderId: string | null;
  readonly notifyCustomer: boolean;
  readonly seen: ObservedCancellationSeenView;
  /** L'étape de l'atelier que l'aperçu a vue ; `null` : proposition qui ne l'a pas figée. */
  readonly workshopStage: ObservedCancellationWorkshopStage | null;
  /** Ce que l'aperçu disait de la marchandise ; `null` : proposition qui ne l'a pas figé. */
  readonly goods: ObservedCancellationGoods | null;
}

/** Une proposition, telle que « À valider » et « Mes propositions » la montrent. */
export interface AdjustmentProposalView {
  readonly id: string;
  readonly orderId: string;
  /** Le numéro de la commande à la proposition. */
  readonly orderReference: string;
  /** Ce que le geste propose : `act.gesture` dit lequel. */
  readonly act:
    | ObservedCancellationActView
    | DeliveredCorrectionActView
    | DeliveredSupplementActView
    | SubstitutionActView
    | DeliveredReviewActView;
  /**
   * Le code du motif, dans la liste du geste (`act.gesture`) : la cause d'une
   * annulation constatée, le motif d'un livré corrigé, d'un complément ou
   * d'un remplacement.
   */
  readonly reasonCode: string;
  /** Le libellé du motif, tiré de la liste du geste : « Client absent ». */
  readonly reasonLabel: string;
  /** Le texte libre saisi, vide s'il n'y en a pas. */
  readonly reason: string;
  /**
   * Qui paie la commande, nommé à la lecture par le commerce : la raison
   * sociale de la société payeuse (le principal qui facture un site, sinon
   * la société qui commande), ou le nom du particulier. `null` : aucun nom
   * lisible.
   */
  readonly payerName: string | null;
  /**
   * L'enseigne de la société payeuse, quand elle en a une ; `null` sinon.
   * L'écran la met en gras, la raison sociale (`payerName`) dessous.
   * Facultatif : un serveur plus ancien ne la sert pas.
   */
  readonly payerTradeName?: string | null;
  readonly status: AdjustmentProposalStatus;
  readonly proposedByStaffId: string;
  /** Le nom de l'auteur, `null` faute de fiche lisible. */
  readonly proposedByName: string | null;
  /** ISO. */
  readonly proposedAt: string;
  /** Vrai : l'appelant en est l'auteur. */
  readonly mine: boolean;
  /** ISO — depuis quand une validation est en cours ; `null` hors de `executing`. */
  readonly executingSince: string | null;
  readonly decidedByStaffId: string | null;
  readonly decidedByName: string | null;
  /** ISO. */
  readonly decidedAt: string | null;
  /** La note d'un refus. */
  readonly decisionNote: string | null;
  /** Le refus du propriétaire, pour une proposition `failed`. */
  readonly failureMessage: string | null;
  /** La trace écrite à la validation. */
  readonly adjustmentId: string | null;
  /** Ce que le geste a rendu, pour une proposition validée ; `null` sinon. */
  readonly result: AdjustmentGestureResultView | null;
  /**
   * La commande est offerte ou interne : le geste n'a aucun effet d'argent,
   * et `seen` dit zéro des deux côtés. Absent pour une commande qui paie — et
   * d'un serveur plus ancien.
   */
  readonly withoutMoney?: WithoutMoneyRegime;
}

/** Une page de propositions, de la plus récente à la plus ancienne. */
export interface AdjustmentProposalsView {
  readonly proposals: readonly AdjustmentProposalView[];
  /** Toutes les propositions du filtre, pas celles de la page. */
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

/**
 * `GET admin/accounting/adjustments/orders/:orderId/adjustment-state` — ce que
 * la fiche d'une commande doit savoir pour offrir ses gestes de rattrapage
 * (`plan-rattrapages-dans-commandes.md`, lot R2) : la même règle que les
 * gestes du pointage, lue pour une seule commande. Ce qui ouvre un geste ici
 * ne le garantit pas : l'aperçu du geste a le dernier mot.
 */
export interface OrderAdjustmentStateView {
  readonly orderId: string;
  /** `AAAA-MM-JJ` ; `null` : jamais remise. Les gestes du livré la demandent. */
  readonly receivedOn: string | null;
  /** Un pointage vivant ferme les gestes jusqu'au dépointage. */
  readonly pointed: boolean;
  /** La proposition qui attend sa validation, ou s'exécute ; elle ferme les gestes. */
  readonly pendingProposal: AdjustmentProposalView | null;
  /**
   * Les gestes qui ont un brouillon vivant sur la commande, dans l'ordre des
   * gestes : le menu y lit les anciens brouillons à reprendre, le panneau
   * « Revoir le bon remis » ceux qu'il fusionne. Vide sans brouillon.
   */
  readonly draftGestures: readonly AdjustmentDraftGesture[];
}
