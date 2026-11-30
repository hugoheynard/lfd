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
import { ProposalWithdrawnEvent } from "../../domain/events/proposal.events.js";
import { AdjustmentProposalRepository } from "../../domain/ports/adjustment-proposal.repository.js";
import { ProposalDrafts } from "../services/proposal-drafts.js";
import { WithdrawProposalCommand } from "./withdraw-proposal.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const WITHDRAW_PROPOSAL_GESTURE = "accounting.adjustments.withdraw-proposal";

/**
 * **Retirer sa proposition** : une transaction — la proposition verrouillée,
 * `pending → withdrawn` (l'agrégat refuse un autre que l'auteur, et tout
 * autre sort que l'attente), son brouillon rouvert (`ProposalDrafts`), le
 * fait au journal, l'intention scellée. Une fois par intention.
 */
@CommandHandler(WithdrawProposalCommand)
export class WithdrawProposalHandler implements ICommandHandler<WithdrawProposalCommand, void> {
  constructor(
    private readonly proposals: AdjustmentProposalRepository,
    private readonly drafts: ProposalDrafts,
    private readonly events: DomainEventPublisher,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: WithdrawProposalCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: WITHDRAW_PROPOSAL_GESTURE,
        subject: intentSubject(command.proposalId),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const proposal = await this.proposals.lockAndLoad(command.proposalId);
          if (proposal === null) {
            throw new ProposalNotFoundError(command.proposalId);
          }
          const at = this.clock.now();
          proposal.withdraw(command.staffUserId, at);
          await this.proposals.save(proposal);
          await this.drafts.afterDecision(proposal.id, command.staffUserId, at);
          await this.events.publishTraced(new ProposalWithdrawnEvent(proposal));
          await seal();
        }),
    );
  }
}
