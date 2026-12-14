import type { SelfApprovalGround } from "../../domain/value-objects/self-approval-ground.js";

/**
 * **« Valider »** une proposition de rattrapage d'argent : le geste a lieu
 * chez son propriétaire (`le-pointage-et-les-rattrapages.md`).
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte. `selfApproval` dit
 * ce qui permettrait à l'auteur de valider lui-même : le contrôleur le lit
 * dans l'accès que la garde a résolu
 * (`b2b_accounting_adjustments_self_approval:write`), jamais du corps ; un
 * geste appliqué par son auteur, validation à quatre yeux éteinte, le pose à
 * `four_eyes_off`.
 */
export class ApproveProposalCommand {
  constructor(
    readonly proposalId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
    readonly selfApproval: SelfApprovalGround,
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
