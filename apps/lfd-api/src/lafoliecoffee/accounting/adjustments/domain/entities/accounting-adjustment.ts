import type { AdjustmentReason } from "../value-objects/adjustment-reason.js";

/**
 * Les gestes de rattrapage tracés. Un lot qui en ajoute un l'ajoute ici et
 * élargit le CHECK `accounting_adjustment_gesture_known`.
 */
export type AdjustmentGesture = "handover_recorded";

/** Ce que la trace d'un retrait enregistré après coup demande. */
export interface HandoverRecordedAdjustment {
  readonly id: string;
  readonly orderId: string;
  readonly reason: AdjustmentReason;
  readonly staffUserId: string;
  readonly recordedAt: Date;
  readonly intentKey: string;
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
    readonly reason: AdjustmentReason,
    readonly staffUserId: string,
    readonly recordedAt: Date,
    readonly intentKey: string,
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
    );
  }
}
