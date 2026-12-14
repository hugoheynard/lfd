import type { ObservedCancellationCause } from "@lfd/contracts";

import { HeldAfterCommit } from "../../../../../platform/database/__tests__/held-after-commit.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { GestureInFlightError } from "../../../../../platform/intent/intent-errors.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  StaffAuthorDirectory,
  StaffAuthors,
} from "../../../../../staff/directory/domain/staff-author-directory.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import {
  ObservedOrderClosure,
  type ObservedClosurePreview,
  type ObservedClosureRequest,
} from "../../../../orders/cancellation/domain/ports/observed-order-closure.js";
import type { AccountingAdjustment } from "../../domain/entities/accounting-adjustment.js";
import { AdjustmentProposal } from "../../domain/entities/adjustment-proposal.js";
import {
  ProposalAlreadyPendingError,
  ProposalDecidedConcurrentlyError,
} from "../../domain/errors/proposal-errors.js";
import { AccountingAdjustmentLedger } from "../../domain/ports/accounting-adjustment.ledger.js";
import { AdjustmentProposalRepository } from "../../domain/ports/adjustment-proposal.repository.js";
import { ApproveProposalHandler } from "../commands/approve-proposal.handler.js";
import { AdjustmentGestureExecutors } from "../gestures/adjustment-gesture-executors.js";
import { ObservedCancellationExecutor } from "../gestures/observed-cancellation.executor.js";
import { AdjustmentBell } from "../services/adjustment-bell.js";
import { PointageFall } from "../services/pointage-fall.js";
import { ProposalBell } from "../services/proposal-bell.js";
import { ProposalDrafts } from "../services/proposal-drafts.js";
import { ProposalExecutionFailures } from "../services/proposal-execution-failures.js";
import { ProposalOutcomes } from "../services/proposal-outcomes.js";
import { MemoryDrafts } from "./draft-doubles.js";
import { MemoryPointages, StepRowsLock } from "./pointage-doubles.js";
import { MemoryFourEyes } from "./review-settings-doubles.js";

/**
 * **Les doubles de la validation à deux** — chacun hérite du port qu'il joue.
 * Instants comparés entre eux seulement, jamais au mur.
 */

export const NOW = new Date(1_900_000_000_000);
export const AUTHOR = "fiche-auteur";
export const APPROVER = "fiche-validateur";
export const SEEN = { regime: "account", totalCents: 4_200, capturedCents: 0 } as const;

/**
 * Les propositions en mémoire, avec ce que la base tient : une seule vivante
 * par commande, et chaque transition conditionnée sur l'état lu.
 */
export class MemoryProposals extends AdjustmentProposalRepository {
  readonly rows = new Map<string, ReturnType<AdjustmentProposal["toSnapshot"]>>();

  add(proposal: AdjustmentProposal): Promise<void> {
    const state = proposal.toSnapshot();
    const live = [...this.rows.values()].some(
      (row) =>
        row.orderId === state.orderId && (row.status === "pending" || row.status === "executing"),
    );
    if (live) {
      return Promise.reject(new ProposalAlreadyPendingError(state.orderReference));
    }
    this.rows.set(state.id, state);
    return Promise.resolve();
  }

  load(proposalId: string): Promise<AdjustmentProposal | null> {
    const row = this.rows.get(proposalId);
    return Promise.resolve(row === undefined ? null : AdjustmentProposal.rehydrate(row));
  }

  lockAndLoad(proposalId: string): Promise<AdjustmentProposal | null> {
    return this.load(proposalId);
  }

  save(proposal: AdjustmentProposal): Promise<void> {
    if (proposal.origin === null) {
      return this.add(proposal);
    }
    if (this.rows.get(proposal.id)?.status !== proposal.origin) {
      return Promise.reject(new ProposalDecidedConcurrentlyError());
    }
    this.rows.set(proposal.id, proposal.toSnapshot());
    return Promise.resolve();
  }

  statusOf(proposalId: string): string | undefined {
    return this.rows.get(proposalId)?.status;
  }
}

/**
 * L'annulation constatée, jouée : l'aperçu rend `preview`, le geste lève la
 * prochaine erreur de `failures`, sinon annule. Comme `runSealed`, une
 * intention déjà aboutie rend sans rien refaire, et une intention en vol
 * refuse le second appel.
 */
export class ScriptedClosure extends ObservedOrderClosure {
  answer: ObservedClosurePreview = {
    kind: "closable",
    outcome: { seen: SEEN, refundCents: 0, closesCollection: true, carriesVoucher: false },
    workshop: { workshopStage: "not_produced", packedAt: null },
    goods: "returned_to_stock",
  };
  readonly failures: Error[] = [];
  readonly requests: ObservedClosureRequest[] = [];
  readonly sealed = new Set<string>();
  private readonly inFlight = new Set<string>();
  cancellations = 0;
  /** Appelé au milieu du geste — pour jouer un second validateur pendant qu'il tourne. */
  during: (() => Promise<void>) | null = null;

  preview(
    _orderId: string,
    _cause: ObservedCancellationCause,
    _keptOrderId: string | null,
  ): Promise<ObservedClosurePreview> {
    return Promise.resolve(this.answer);
  }

  async close(request: ObservedClosureRequest): Promise<void> {
    this.requests.push(request);
    const intent = `${request.intent.actorId}|${request.intent.key}`;
    if (this.sealed.has(intent)) {
      return;
    }
    if (this.inFlight.has(intent)) {
      throw new GestureInFlightError();
    }
    this.inFlight.add(intent);
    try {
      await this.act(intent);
    } finally {
      this.inFlight.delete(intent);
    }
  }

  private async act(intent: string): Promise<void> {
    if (this.during !== null) {
      const during = this.during;
      this.during = null;
      await during();
    }
    const failure = this.failures.shift();
    if (failure !== undefined) {
      throw failure;
    }
    this.cancellations += 1;
    this.sealed.add(intent);
  }
}

export class RecordingLedger extends AccountingAdjustmentLedger {
  readonly recorded: AccountingAdjustment[] = [];
  /** Lever une fois, à la prochaine trace : une coupure entre le geste et la seconde unité. */
  failNext = false;

  record(adjustment: AccountingAdjustment): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error("connexion perdue"));
    }
    this.recorded.push(adjustment);
    return Promise.resolve();
  }
}

export class RecordingNotifier extends StaffNotifier {
  readonly notices: StaffNotice[] = [];

  notify(notices: readonly StaffNotice[]): Promise<void> {
    this.notices.push(...notices);
    return Promise.resolve();
  }
}

/** L'annuaire ne connaît personne : la cloche nomme par l'id. */
export class NoAuthors extends StaffAuthorDirectory {
  identify(): Promise<StaffAuthors> {
    return Promise.resolve(new StaffAuthors(new Map()));
  }
}

/** Tout ce qu'un handler de la validation à deux reçoit, en doubles. */
export function proposalScene() {
  const proposals = new MemoryProposals();
  const closure = new ScriptedClosure();
  const executors = new AdjustmentGestureExecutors([new ObservedCancellationExecutor(closure)]);
  const events = new RecordingPublisher();
  const uow = new DirectUnitOfWork();
  const clock = new FixedClock(NOW);
  const afterCommit = new HeldAfterCommit();
  const notifier = new RecordingNotifier();
  const ledger = new RecordingLedger();
  const pointages = new MemoryPointages();
  const drafts = new MemoryDrafts();
  const proposalDrafts = new ProposalDrafts(drafts);
  const parts = {
    proposals,
    drafts,
    proposalDrafts,
    closure,
    executors,
    events,
    uow,
    clock,
    afterCommit,
    notifier,
    ledger,
    pointages,
    intents: inMemoryIntents(),
    ids: new FixedIdGenerator("adj"),
    proposalBell: new ProposalBell(notifier, new NoAuthors(), afterCommit, new BackgroundWork()),
    adjustmentBell: new AdjustmentBell(
      notifier,
      new NoAuthors(),
      afterCommit,
      new BackgroundWork(),
    ),
    fall: new PointageFall(pointages, new StepRowsLock({ log: [] }), events),
    failures: new ProposalExecutionFailures(proposals, proposalDrafts, events, clock, uow),
    /** Ligne absente au départ : la validation à quatre yeux est allumée. */
    fourEyes: new MemoryFourEyes(),
  };
  /**
   * Proposer ou appliquer, par la vraie validation montée sur cette scène —
   * avec les exécuteurs du geste éprouvé.
   */
  const outcomesFor = (gestures: AdjustmentGestureExecutors = executors): ProposalOutcomes =>
    new ProposalOutcomes(
      parts.fourEyes,
      new ApproveProposalHandler(
        proposals,
        gestures,
        parts.failures,
        ledger,
        parts.adjustmentBell,
        parts.fall,
        events,
        parts.intents,
        parts.ids,
        clock,
        uow,
      ),
    );
  return { ...parts, outcomesFor };
}

/** Une proposition en attente, rangée telle que proposer l'écrit. */
export async function pendingProposal(
  proposals: MemoryProposals,
  overrides: Partial<{ id: string; orderId: string; author: string }> = {},
): Promise<AdjustmentProposal> {
  const proposal = AdjustmentProposal.propose({
    id: overrides.id ?? "prop_1",
    orderId: overrides.orderId ?? "ord_1",
    orderReference: "ORD-0042",
    act: {
      gesture: "observed_cancellation",
      payload: { cause: "customer_absent", keptOrderId: null, notifyCustomer: false },
      seen: { ...SEEN },
    },
    reason: new ObservedCancellationExecutor(new ScriptedClosure()).reasonOf(
      "customer_absent",
      "personne au comptoir",
    ),
    proposedByStaffId: overrides.author ?? AUTHOR,
    proposedAt: new Date(NOW.getTime() - 3_600_000),
    intentKey: "intent-proposer",
  });
  await proposals.add(proposal);
  return proposal;
}
