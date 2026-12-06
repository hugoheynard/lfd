import type { StaffPermission } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { AfterCommit } from "../../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import { StaffAuthorDirectory } from "../../../../../staff/directory/domain/staff-author-directory.js";
import { StaffNotifier } from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import type { AdjustmentProposal } from "../../domain/entities/adjustment-proposal.js";
import { gestureWordsOf } from "./adjustment-notices.js";

/** Qui reçoit : qui valide les propositions. Résolu à l'envoi par la cloche. */
const AUDIENCE: StaffPermission = "b2b_accounting_adjustments_approval:write";

const KIND = "accounting.adjustment_proposal";
const RUNG = "accounting-adjustment-proposal-bell";

/**
 * **La cloche d'une proposition neuve** (`le-pointage-et-les-rattrapages.md`,
 * « La trace et la cloche ») : qui tient la validation apprend qu'un rattrapage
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

  /** Le geste se nomme par ses mots, avec son article : « un livré corrigé », « une annulation constatée ». */
  ringAfterCommit(proposal: AdjustmentProposal, proposedAt: Date): void {
    this.afterCommit.defer(() => this.work.track(this.ring(proposal, proposedAt), RUNG), RUNG);
  }

  private async ring(proposal: AdjustmentProposal, proposedAt: Date): Promise<void> {
    const gesture = gestureWordsOf(proposal.act.gesture).indefinite;
    const capitalised = gesture.charAt(0).toUpperCase() + gesture.slice(1);
    const authorId = proposal.proposedByStaffId;
    const author = (await this.authors.identify([authorId])).nameOf(authorId) ?? authorId;
    await this.notifier.notify([
      {
        kind: KIND,
        subject: `${capitalised} attend votre validation — ${proposal.orderReference}`,
        body: `${author} propose ${gesture} de ${proposal.orderReference}. Rien n'est fait tant qu'une autre personne ne l'a pas validée, et la facture du client est retenue.`,
        link: `/commandes/${proposal.orderId}`,
        idempotencyKey: `${KIND}:${authorId}:${proposal.intentKey}`,
        occurredAt: proposedAt,
        audience: AUDIENCE,
      },
    ]);
  }
}
