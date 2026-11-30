import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { ProposalNotFoundError } from "../../domain/errors/proposal-errors.js";
import { ProposalRejectedEvent } from "../../domain/events/proposal.events.js";
import { AdjustmentProposalRepository } from "../../domain/ports/adjustment-proposal.repository.js";
import { ProposalDrafts } from "../services/proposal-drafts.js";
import { RejectProposalCommand } from "./reject-proposal.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const REJECT_PROPOSAL_GESTURE = "accounting.adjustments.reject-proposal";

/**
 * **Refuser une proposition** : une transaction — la proposition verrouillée,
 * `pending → rejected` avec la note (l'agrégat refuse une note vide, l'auteur,
 * et tout autre sort que l'attente), son brouillon rouvert (`ProposalDrafts`),
 * le fait au journal, l'intention scellée.
 * Une fois par intention.
 */
@CommandHandler(RejectProposalCommand)
export class RejectProposalHandler implements ICommandHandler<RejectProposalCommand, void> {
  constructor(
    private readonly proposals: AdjustmentProposalRepository,
    private readonly drafts: ProposalDrafts,
    private readonly events: DomainEventPublisher,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RejectProposalCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: REJECT_PROPOSAL_GESTURE,
        subject: intentSubject(command.proposalId, command.note.trim()),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const proposal = await this.proposals.lockAndLoad(command.proposalId);
          if (proposal === null) {
            throw new ProposalNotFoundError(command.proposalId);
          }
          const at = this.clock.now();
          proposal.reject(command.staffUserId, command.note, at);
          await this.proposals.save(proposal);
          await this.drafts.afterDecision(proposal.id, command.staffUserId, at);
          await this.events.publishTraced(new ProposalRejectedEvent(proposal, command.note.trim()));
          await seal();
        }),
    );
  }
}
