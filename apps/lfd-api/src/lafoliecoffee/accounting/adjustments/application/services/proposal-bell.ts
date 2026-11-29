import type { StaffPermission } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { AfterCommit } from "../../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import { StaffAuthorDirectory } from "../../../../../staff/directory/domain/staff-author-directory.js";
import { StaffNotifier } from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import type { AdjustmentProposal } from "../../domain/entities/adjustment-proposal.js";

/** Qui reçoit : qui valide les propositions. Résolu à l'envoi par la cloche. */
const AUDIENCE: StaffPermission = "b2b_accounting_adjustments_approval:write";

const KIND = "accounting.adjustment_proposal";
const RUNG = "accounting-adjustment-proposal-bell";

/**
 * **La cloche d'une proposition neuve** (`plan-pointage-avant-facture.md`,
 * § 29, « La cloche ») : qui tient la validation apprend qu'un rattrapage
 * d'argent attend. Elle sonne APRÈS la validation de la transaction
 * (`AfterCommit`) : une proposition refusée ne prévient personne. Un envoi
 * qui échoue est journalisé par `BackgroundWork` et ne défait pas la
 * proposition.
 *
 * Clé `accounting.adjustment_proposal:<auteur>:<clé d'intention>` : une
 * proposition rejouée ne sonne qu'une fois.
 */
@Injectable()
export class ProposalBell {
  constructor(
    private readonly notifier: StaffNotifier,
    private readonly authors: StaffAuthorDirectory,
    private readonly afterCommit: AfterCommit,
    private readonly work: BackgroundWork,
  ) {}

  /** @param label ce que le geste est, en mots : « annulation constatée ». */
  ringAfterCommit(proposal: AdjustmentProposal, label: string, proposedAt: Date): void {
    this.afterCommit.defer(
      () => this.work.track(this.ring(proposal, label, proposedAt), RUNG),
      RUNG,
    );
  }

  private async ring(proposal: AdjustmentProposal, label: string, proposedAt: Date): Promise<void> {
    const authorId = proposal.proposedByStaffId;
    const author = (await this.authors.identify([authorId])).nameOf(authorId) ?? authorId;
    await this.notifier.notify([
      {
        kind: KIND,
        subject: `Une ${label} attend votre validation — ${proposal.orderReference}`,
        body: `${author} propose une ${label} de ${proposal.orderReference}. Rien n'est fait tant qu'une autre personne ne l'a pas validée, et la facture du client est retenue.`,
        link: `/commandes/${proposal.orderId}`,
        idempotencyKey: `${KIND}:${authorId}:${proposal.intentKey}`,
        occurredAt: proposedAt,
        audience: AUDIENCE,
      },
    ]);
  }
}
