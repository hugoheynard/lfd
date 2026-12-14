import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { OrderNotFoundError } from "../../../../orders/domain/errors/order-errors.js";
import { OrderNumberReader } from "../../../../orders/domain/ports/order-number.reader.js";
import { AdjustmentProposal } from "../../domain/entities/adjustment-proposal.js";
import {
  ProposalPreviewRefusedError,
  ProposalSeenChangedError,
} from "../../domain/errors/proposal-errors.js";
import { ProposalProposedEvent } from "../../domain/events/proposal.events.js";
import { AdjustmentProposalRepository } from "../../domain/ports/adjustment-proposal.repository.js";
import { sameDocument } from "../../domain/services/gesture-documents.js";
import { AdjustmentGestureExecutors } from "../gestures/adjustment-gesture-executors.js";
import { ProposalBell } from "../services/proposal-bell.js";
import {
  ProposalOutcomes,
  SEALED_PROPOSAL_REPLAY,
  type ProposalOutcome,
  type SealedProposal,
} from "../services/proposal-outcomes.js";
import { ProposeObservedCancellationCommand } from "./propose-observed-cancellation.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const PROPOSE_OBSERVED_CANCELLATION_GESTURE =
  "accounting.adjustments.propose-observed-cancellation";

/** La valeur du geste au registre des exécuteurs, et au CHECK de la proposition. */
const GESTURE = "observed_cancellation";

/**
 * **Proposer une annulation constatée** (`le-pointage-et-les-rattrapages.md`). Hors transaction : la demande lue par le schéma du geste, le
 * motif jugé, l'aperçu refait par le propriétaire — un refus est dit tel
 * quel, et un `seen` qui n'est plus celui de l'aperçu refuse : l'auteur
 * propose ce qu'il a vu. Le `payload` rangé est celui que l'aperçu rend :
 * l'étape de l'atelier et la marchandise qu'il a vues y sont figées pour
 * « À valider ». Puis une transaction : la proposition écrite (une
 * seule vivante par commande), le fait au journal, l'intention scellée. La
 * cloche de la validation sonne après la validation de la transaction.
 *
 * Validation à quatre yeux éteinte, la proposition est aussitôt validée par
 * son auteur (`ProposalOutcomes`) et ne sonne pas la cloche « proposition
 * neuve ». Rend la proposition, appliquée ou en attente. Une fois par intention.
 *
 * @throws {ProposalPreviewRefusedError} @throws {ProposalSeenChangedError}
 * @throws {ProposalAlreadyPendingError} @throws {AdjustmentReasonInvalidError}
 */
@CommandHandler(ProposeObservedCancellationCommand)
export class ProposeObservedCancellationHandler implements ICommandHandler<
  ProposeObservedCancellationCommand,
  ProposalOutcome
> {
  constructor(
    private readonly executors: AdjustmentGestureExecutors,
    private readonly proposals: AdjustmentProposalRepository,
    private readonly numbers: OrderNumberReader,
    private readonly bell: ProposalBell,
    private readonly outcomes: ProposalOutcomes,
    private readonly events: DomainEventPublisher,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ProposeObservedCancellationCommand): Promise<ProposalOutcome> {
    const sealed = await this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: PROPOSE_OBSERVED_CANCELLATION_GESTURE,
        subject: intentSubject(
          command.orderId,
          command.cause,
          command.keptOrderId,
          command.reasonText.trim(),
          command.notifyCustomer,
          command.seen,
        ),
      },
      SEALED_PROPOSAL_REPLAY,
      (seal) => this.propose(command, seal),
    );
    return this.outcomes.conclude(sealed, command.staffUserId, command.intentKey);
  }

  private async propose(
    command: ProposeObservedCancellationCommand,
    seal: (sealed: SealedProposal) => Promise<void>,
  ): Promise<SealedProposal> {
    const executor = this.executors.of(GESTURE);
    const payload = executor.readPayload({
      cause: command.cause,
      keptOrderId: command.keptOrderId,
      notifyCustomer: command.notifyCustomer,
    });
    const seen = executor.readSeen({ ...command.seen });
    const reason = executor.reasonOf(command.cause, command.reasonText);
    const preview = await executor.preview(command.orderId, payload);
    if (preview.kind === "refused") {
      throw new ProposalPreviewRefusedError(preview.code, preview.message);
    }
    if (!sameDocument(preview.seen, seen)) {
      throw new ProposalSeenChangedError();
    }
    const reference = (await this.numbers.numbersOf([command.orderId])).get(command.orderId);
    if (reference === undefined) {
      throw new OrderNotFoundError(command.orderId);
    }
    const proposedAt = this.clock.now();
    const proposal = AdjustmentProposal.propose({
      id: this.ids.next(),
      orderId: command.orderId,
      orderReference: reference,
      act: { gesture: executor.gesture, payload: preview.payload ?? payload, seen },
      reason,
      proposedByStaffId: command.staffUserId,
      proposedAt,
      intentKey: command.intentKey,
    });
    // Lu avant d'écrire : appliquée, la proposition ne sonne pas « proposition neuve ».
    const applies = await this.outcomes.applies();
    return this.uow.run(async () => {
      await this.proposals.add(proposal);
      await this.events.publishTraced(new ProposalProposedEvent(proposal));
      if (!applies) {
        this.bell.ringAfterCommit(proposal, proposedAt);
      }
      const sealed = { id: proposal.id, applies };
      await seal(sealed);
      return sealed;
    });
  }
}
