import { Injectable, Logger } from "@nestjs/common";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../../platform/time/clock.js";
import {
  ProposalExecutionFailedError,
  ProposalExecutionInFlightError,
  ProposalExecutionInterruptedError,
  ProposalExecutionMismatchError,
} from "../../domain/errors/proposal-execution-errors.js";
import { ProposalNotFoundError } from "../../domain/errors/proposal-errors.js";
import { ProposalFailedEvent } from "../../domain/events/proposal.events.js";
import { AdjustmentProposalRepository } from "../../domain/ports/adjustment-proposal.repository.js";
import type { AdjustmentGestureExecutor } from "../gestures/adjustment-gesture-executor.js";
import { executionFailureOf } from "../gestures/execution-failure.js";
import { ProposalDrafts } from "./proposal-drafts.js";

/**
 * **Ce que la validation fait d'un geste qui n'a pas abouti**
 * (`le-pointage-et-les-rattrapages.md`) :
 *
 * - une erreur d'intention : aucune transition — une autre validation tient
 *   le geste, ou le registre l'a vu avec d'autres valeurs (une anomalie,
 *   journalisée) ;
 * - une panne : `executing → pending`, sans fait au journal (rien n'a changé
 *   pour la proposition) ; la facture reste retenue ;
 * - un refus du propriétaire : `executing → failed`, avec son message, et le
 *   fait au journal ; le brouillon d'où vient la proposition est rouvert,
 *   comme au refus et au retrait — la saisie n'est pas perdue.
 *
 * Chaque transition est une unité à elle, conditionnée sur `executing` : si
 * une autre validation a achevé entre-temps, rien n'est réécrit.
 */
@Injectable()
export class ProposalExecutionFailures {
  private readonly logger = new Logger(ProposalExecutionFailures.name);

  constructor(
    private readonly proposals: AdjustmentProposalRepository,
    private readonly drafts: ProposalDrafts,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  /** Range ce que l'échec impose, et rend l'erreur à lever pour qui a cliqué. */
  async settle(
    proposalId: string,
    approverId: string,
    executor: AdjustmentGestureExecutor | null,
    error: unknown,
  ): Promise<Error> {
    const failure = executionFailureOf(error, executor);
    if (failure.kind === "in_flight") {
      return new ProposalExecutionInFlightError(error);
    }
    if (failure.kind === "mismatch") {
      this.logger.error(
        `Anomalie : l'intention de la proposition ${proposalId} a été servie pour d'autres valeurs.`,
      );
      return new ProposalExecutionMismatchError(error);
    }
    if (failure.kind === "interrupted") {
      await this.backToPending(proposalId);
      return new ProposalExecutionInterruptedError(error);
    }
    await this.fail(proposalId, approverId, failure.message);
    return new ProposalExecutionFailedError(failure.message, error);
  }

  private backToPending(proposalId: string): Promise<void> {
    return this.uow.run(async () => {
      const proposal = await this.lock(proposalId);
      if (proposal.status !== "executing") {
        return;
      }
      proposal.backToPending();
      await this.proposals.save(proposal);
    });
  }

  private fail(proposalId: string, approverId: string, message: string): Promise<void> {
    return this.uow.run(async () => {
      const proposal = await this.lock(proposalId);
      if (proposal.status !== "executing") {
        return;
      }
      const failedAt = this.clock.now();
      proposal.fail(approverId, message, failedAt);
      await this.proposals.save(proposal);
      await this.drafts.afterDecision(proposalId, approverId, failedAt);
      await this.events.publishTraced(new ProposalFailedEvent(proposal, message));
    });
  }

  private async lock(proposalId: string) {
    const proposal = await this.proposals.lockAndLoad(proposalId);
    if (proposal === null) {
      throw new ProposalNotFoundError(proposalId);
    }
    return proposal;
  }
}
