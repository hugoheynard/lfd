/**
 * **« Valider »** une proposition de rattrapage d'argent : le geste a lieu
 * chez son propriétaire (`plan-pointage-avant-facture.md`, §§ 26, 29 et 30).
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte. `canSelfApprove` est
 * lu par le contrôleur dans l'accès que la garde a résolu
 * (`b2b_accounting_adjustments_self_approval:write`) — jamais du corps.
 */
export class ApproveProposalCommand {
  constructor(
    readonly proposalId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
    readonly canSelfApprove: boolean,
  ) {}
}

/**
 * Ce que la validation rend : la trace écrite, si la proposition l'était
 * déjà, et ce que le geste a rendu (rien pour une annulation constatée).
 */
export interface ProposalApproval {
  readonly adjustmentId: string;
  readonly alreadyApproved: boolean;
  readonly result: Readonly<Record<string, string | boolean | null>>;
}
