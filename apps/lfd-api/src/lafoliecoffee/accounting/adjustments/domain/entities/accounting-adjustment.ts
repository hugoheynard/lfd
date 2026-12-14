import type { StopAdjustmentOutcome } from "@lfd/contracts";

import type { AdjustmentReason } from "../value-objects/adjustment-reason.js";
import type { LineReason } from "../value-objects/delivered-review-reason.js";
import type { SelfApprovalReason } from "../value-objects/self-approval-ground.js";

/**
 * Les gestes de rattrapage tracés. Un lot qui en ajoute un l'ajoute ici et
 * élargit le CHECK `accounting_adjustment_gesture_known`.
 */
export type AdjustmentGesture =
  | "handover_recorded"
  | "stop_handed_over"
  | "stop_already_handed_over"
  | "stop_brought_back"
  | "stop_order_cancelled"
  | "observed_cancellation"
  | "delivered_correction"
  | "supplement"
  | "substitution"
  | "delivered_review";

/**
 * Le motif tracé : chaque geste a sa liste (celle des gestes immédiats,
 * `AdjustmentReason` ; la cause d'une annulation constatée…), la trace en
 * garde le code et la phrase.
 */
export interface TracedReason {
  readonly code: string;
  readonly text: string;
  describe(): string;
}

/**
 * La validation d'un geste validé à deux : sa proposition, qui l'a validé, et
 * si c'était son auteur, sur quel motif. `null` pour un geste immédiat.
 */
export interface AdjustmentApproval {
  readonly proposalId: string;
  readonly approvedByStaffId: string;
  readonly selfApproved: boolean;
  /** Le motif d'une validation par son auteur ; `null` pour une autre personne. */
  readonly selfApprovalGround: SelfApprovalReason | null;
}

/**
 * Le geste tracé de chaque issue d'un arrêt constaté : le taux de commandes
 * sans rattrapage les détaille séparément — une remise oubliée, un arrêt
 * resté ouvert après un retrait au comptoir et une marchandise revenue ne
 * disent pas la même chose de l'exploitation.
 */
const STOP_GESTURES: Readonly<Record<StopAdjustmentOutcome, AdjustmentGesture>> = {
  handed_over: "stop_handed_over",
  already_handed_over: "stop_already_handed_over",
  brought_back: "stop_brought_back",
  order_cancelled: "stop_order_cancelled",
};

/** Ce que la trace d'un retrait enregistré après coup demande. */
export interface HandoverRecordedAdjustment {
  readonly id: string;
  readonly orderId: string;
  readonly reason: AdjustmentReason;
  readonly staffUserId: string;
  readonly recordedAt: Date;
  readonly intentKey: string;
}

/** Ce que la trace d'un arrêt constaté après coup demande : la trace d'un retrait, et l'issue. */
export interface StopResolvedAdjustment extends HandoverRecordedAdjustment {
  readonly outcome: StopAdjustmentOutcome;
}

/**
 * Ce que la trace d'un geste validé à deux demande. `staffUserId` et
 * `intentKey` sont ceux de l'AUTEUR de la proposition ; le validateur est
 * dans `approval`.
 */
export interface ValidatedAdjustment {
  readonly id: string;
  readonly orderId: string;
  readonly gesture: AdjustmentGesture;
  readonly reason: TracedReason;
  readonly staffUserId: string;
  readonly recordedAt: Date;
  readonly intentKey: string;
  readonly approval: AdjustmentApproval;
  /** Les motifs propres des lignes d'une revue du bon remis ; absent : aucun. */
  readonly lineReasons?: readonly LineReason[] | undefined;
}

/**
 * **Un rattrapage fait par la comptabilité** — une ligne par geste, jamais
 * modifiée ni effacée (`accounting_adjustment`, déclencheur en base).
 *
 * Le fait rattrapé reste écrit par son propriétaire (le retrait atteste le
 * retrait) ; la trace dit qui l'a rattrapé, quand et pourquoi. C'est sur elle
 * que se compte la part des commandes passées par le flux sans rattrapage, et
 * c'est l'instant d'enregistrement — distinct de l'instant déclaré du fait —
 * qu'un pointage compare.
 */
export class AccountingAdjustment {
  private constructor(
    readonly id: string,
    readonly orderId: string,
    readonly gesture: AdjustmentGesture,
    readonly reason: TracedReason,
    /** L'auteur du geste — pour un geste validé à deux, celui qui l'a proposé. */
    readonly staffUserId: string,
    readonly recordedAt: Date,
    readonly intentKey: string,
    readonly approval: AdjustmentApproval | null,
    /** Les motifs propres des lignes (`line_reasons`) ; vide : le motif commun vaut pour tout. */
    readonly lineReasons: readonly LineReason[] = [],
  ) {}

  /** Le retrait d'une commande, enregistré après coup. */
  static handoverRecorded(adjustment: HandoverRecordedAdjustment): AccountingAdjustment {
    return new AccountingAdjustment(
      adjustment.id,
      adjustment.orderId,
      "handover_recorded",
      adjustment.reason,
      adjustment.staffUserId,
      adjustment.recordedAt,
      adjustment.intentKey,
      null,
    );
  }

  /**
   * L'arrêt resté ouvert d'une tournée partie, constaté après coup — la
   * commande est celle de l'arrêt, le geste dit l'issue.
   */
  static stopResolved(adjustment: StopResolvedAdjustment): AccountingAdjustment {
    return new AccountingAdjustment(
      adjustment.id,
      adjustment.orderId,
      STOP_GESTURES[adjustment.outcome],
      adjustment.reason,
      adjustment.staffUserId,
      adjustment.recordedAt,
      adjustment.intentKey,
      null,
    );
  }

  /**
   * Un geste d'argent, fait chez son propriétaire à la validation d'une
   * proposition (l'annulation constatée d'abord). Le validateur n'est l'auteur
   * que sur un motif — son droit propre, ou la validation à quatre yeux
   * éteinte : la base revérifie l'un et l'autre
   * (`accounting_adjustment_self_approval_true`, `…_self_approval_ground_known`).
   */
  static validated(adjustment: ValidatedAdjustment): AccountingAdjustment {
    return new AccountingAdjustment(
      adjustment.id,
      adjustment.orderId,
      adjustment.gesture,
      adjustment.reason,
      adjustment.staffUserId,
      adjustment.recordedAt,
      adjustment.intentKey,
      adjustment.approval,
      adjustment.lineReasons ?? [],
    );
  }
}
