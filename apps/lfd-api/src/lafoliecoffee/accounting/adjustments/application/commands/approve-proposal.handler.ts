import { Logger } from "@nestjs/common";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  OncePerIntent,
  readIntentBoolean,
  readIntentString,
  type IntentCodec,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { AccountingAdjustment } from "../../domain/entities/accounting-adjustment.js";
import type {
  AdjustmentProposal,
  GestureResult,
} from "../../domain/entities/adjustment-proposal.js";
import { ProposalNotFoundError } from "../../domain/errors/proposal-errors.js";
import { ProposalApprovedEvent } from "../../domain/events/proposal.events.js";
import { AccountingAdjustmentLedger } from "../../domain/ports/accounting-adjustment.ledger.js";
import { AdjustmentProposalRepository } from "../../domain/ports/adjustment-proposal.repository.js";
import type { AdjustmentGestureExecutor } from "../gestures/adjustment-gesture-executor.js";
import { AdjustmentGestureExecutors } from "../gestures/adjustment-gesture-executors.js";
import { proposalIntentOf } from "../gestures/proposal-intent.js";
import { AdjustmentBell } from "../services/adjustment-bell.js";
import { validatedProposalNotice } from "../services/adjustment-notices.js";
import { PointageFall } from "../services/pointage-fall.js";
import { ProposalExecutionFailures } from "../services/proposal-execution-failures.js";
import { ApproveProposalCommand, type ProposalApproval } from "./approve-proposal.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const APPROVE_PROPOSAL_GESTURE = "accounting.adjustments.approve-proposal";

/** Le résultat du geste se range à plat dans le registre des intentions, sous ce préfixe. */
const RESULT_PREFIX = "result.";

const APPROVAL_REPLAY: IntentCodec<ProposalApproval> = {
  write: (approval) => ({
    adjustmentId: approval.adjustmentId,
    alreadyApproved: approval.alreadyApproved,
    ...Object.fromEntries(
      Object.entries(approval.result).map(([key, value]) => [`${RESULT_PREFIX}${key}`, value]),
    ),
  }),
  read: (record, gesture) => ({
    adjustmentId: readIntentString(record, "adjustmentId", gesture),
    alreadyApproved: readIntentBoolean(record, "alreadyApproved", gesture),
    result: Object.fromEntries(
      Object.entries(record)
        .filter(([key]) => key.startsWith(RESULT_PREFIX))
        .map(([key, value]) => [key.slice(RESULT_PREFIX.length), value]),
    ),
  }),
};

/** Une proposition déjà validée, telle que la validation la rend ; `null` sinon. */
function alreadyApproved(proposal: AdjustmentProposal): ProposalApproval | null {
  const { adjustmentId, result } = proposal;
  if (proposal.status !== "approved" || adjustmentId === null || result === null) {
    return null;
  }
  return { adjustmentId, alreadyApproved: true, result };
}

/**
 * **Valider une proposition** (`le-pointage-et-les-rattrapages.md`, révisé
 * par le § 30). Trois temps, et jamais une seule transaction — le propriétaire
 * garde les siennes, et son ordre avec Stripe :
 *
 * 1. une unité : la proposition verrouillée, `pending → executing` (ou une
 *    validation restée en cours, reprise), l'auteur refusé sans son droit
 *    propre. Déjà validée : « déjà validée », sans erreur ;
 * 2. hors unité : le geste chez son propriétaire, par l'exécuteur de son
 *    geste, scellé par l'intention de la proposition — il rejuge et compare
 *    `seen` avant d'écrire ;
 * 3. une unité : la proposition verrouillée de nouveau, la trace écrite (le
 *    validateur est celui qui achève), `executing → approved`, le pointage
 *    tombé, le fait au journal ; la cloche sonne après validation.
 *
 * Un échec à l'étape 2 suit la liste fermée du § 30 S5
 * ({@link ProposalExecutionFailures}). Une fois par intention.
 */
@CommandHandler(ApproveProposalCommand)
export class ApproveProposalHandler implements ICommandHandler<
  ApproveProposalCommand,
  ProposalApproval
> {
  private readonly logger = new Logger(ApproveProposalHandler.name);

  constructor(
    private readonly proposals: AdjustmentProposalRepository,
    private readonly executors: AdjustmentGestureExecutors,
    private readonly failures: ProposalExecutionFailures,
    private readonly ledger: AccountingAdjustmentLedger,
    private readonly bell: AdjustmentBell,
    private readonly fall: PointageFall,
    private readonly events: DomainEventPublisher,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ApproveProposalCommand): Promise<ProposalApproval> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: APPROVE_PROPOSAL_GESTURE,
        subject: intentSubject(command.proposalId),
      },
      APPROVAL_REPLAY,
      (seal) => this.approve(command, seal),
    );
  }

  private async approve(
    command: ApproveProposalCommand,
    seal: (approval: ProposalApproval) => Promise<void>,
  ): Promise<ProposalApproval> {
    const started = await this.start(command);
    if (started.kind === "already") {
      return started.approval;
    }
    const done = await this.runGesture(started.proposal, command.staffUserId);
    return this.finish(command, done, seal);
  }

  /** Étape 1. */
  private start(
    command: ApproveProposalCommand,
  ): Promise<
    | { readonly kind: "already"; readonly approval: ProposalApproval }
    | { readonly kind: "started"; readonly proposal: AdjustmentProposal }
  > {
    return this.uow.run(async () => {
      const proposal = await this.lock(command.proposalId);
      const approval = alreadyApproved(proposal);
      if (approval !== null) {
        return { kind: "already", approval };
      }
      proposal.startExecution(command.staffUserId, command.selfApproval, this.clock.now());
      await this.proposals.save(proposal);
      return { kind: "started", proposal };
    });
  }

  /** Étape 2 : rend l'exécuteur du geste et ce qu'il a rendu, ou lève ce que l'échec impose. */
  private async runGesture(
    proposal: AdjustmentProposal,
    approverId: string,
  ): Promise<{ readonly executor: AdjustmentGestureExecutor; readonly result: GestureResult }> {
    let executor: AdjustmentGestureExecutor | null = null;
    try {
      executor = this.executors.of(proposal.act.gesture);
      const result = await executor.execute({
        proposalId: proposal.id,
        orderId: proposal.orderId,
        payload: executor.readPayload(proposal.act.payload),
        seen: executor.readSeen(proposal.act.seen),
        reasonCode: proposal.reasonCode,
        reasonText: proposal.reasonText,
        authorStaffId: proposal.proposedByStaffId,
        intent: proposalIntentOf(proposal.id),
      });
      return { executor, result };
    } catch (error) {
      this.logger.warn(`La validation de la proposition ${proposal.id} n'a pas abouti.`);
      throw await this.failures.settle(proposal.id, approverId, executor, error);
    }
  }

  /** Étape 3 : idempotente, conditionnée sur `executing`. */
  private finish(
    command: ApproveProposalCommand,
    {
      executor,
      result,
    }: { readonly executor: AdjustmentGestureExecutor; readonly result: GestureResult },
    seal: (approval: ProposalApproval) => Promise<void>,
  ): Promise<ProposalApproval> {
    return this.uow.run(async () => {
      const proposal = await this.lock(command.proposalId);
      const already = alreadyApproved(proposal);
      if (already !== null) {
        return already;
      }
      const now = this.clock.now();
      const adjustment = this.traceOf(proposal, { executor, result }, command, now);
      await this.ledger.record(adjustment);
      await this.proposals.save(proposal);
      const payload = executor.readPayload(proposal.act.payload);
      // Dans l'ordre binaire des identifiants, celui de tous les verrous de commandes.
      for (const orderId of [proposal.orderId, ...executor.otherOrdersOf(payload)].sort()) {
        await this.fall.drop(orderId, "adjusted", now);
      }
      await this.events.publishTraced(
        new ProposalApprovedEvent(
          proposal,
          adjustment.approval?.selfApprovalGround ?? null,
          adjustment.lineReasons,
          executor.keptOriginalsOf(payload),
        ),
      );
      this.bell.ringAfterCommit(
        validatedProposalNotice({
          adjustment,
          reference: proposal.orderReference,
          gesture: executor.gesture,
        }),
      );
      const approval = { adjustmentId: adjustment.id, alreadyApproved: false, result };
      await seal(approval);
      return approval;
    });
  }

  /** La proposition validée par qui achève la validation, et la trace qui le dit. */
  private traceOf(
    proposal: AdjustmentProposal,
    {
      executor,
      result,
    }: { readonly executor: AdjustmentGestureExecutor; readonly result: GestureResult },
    command: ApproveProposalCommand,
    now: Date,
  ): AccountingAdjustment {
    const id = this.ids.next();
    const approval = proposal.approve(
      command.staffUserId,
      { id, result },
      command.selfApproval,
      now,
    );
    return AccountingAdjustment.validated({
      id,
      orderId: proposal.orderId,
      gesture: proposal.act.gesture,
      reason: executor.reasonOf(proposal.reasonCode, proposal.reasonText),
      staffUserId: proposal.proposedByStaffId,
      recordedAt: now,
      intentKey: proposal.intentKey,
      approval,
      lineReasons: executor.lineReasonsOf(executor.readPayload(proposal.act.payload)),
    });
  }

  private async lock(proposalId: string): Promise<AdjustmentProposal> {
    const proposal = await this.proposals.lockAndLoad(proposalId);
    if (proposal === null) {
      throw new ProposalNotFoundError(proposalId);
    }
    return proposal;
  }
}
