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
import { ProposalDrafts } from "../services/proposal-drafts.js";
import { ProposeDeliveredSupplementCommand } from "./propose-delivered-supplement.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const PROPOSE_DELIVERED_SUPPLEMENT_GESTURE =
  "accounting.adjustments.propose-delivered-supplement";

/** La valeur du geste au registre des exécuteurs, et au CHECK de la proposition. */
const GESTURE = "supplement";

/**
 * **Proposer un complément constaté après coup** (`le-pointage-et-les-rattrapages.md`), sur la mécanique du livré corrigé. Hors transaction : la
 * demande lue par le schéma du geste, le motif jugé, l'aperçu refait par les
 * commandes — un refus est dit tel quel, et un `seen` qui n'est plus celui de
 * l'aperçu refuse. Puis une transaction : la proposition écrite (une
 * seule vivante par commande), son brouillon passé « proposé » quand elle en
 * vient (sur la dernière révision, du même geste), le fait au journal,
 * l'intention scellée. La cloche de la validation sonne après la validation
 * de la transaction.
 *
 * Validation à quatre yeux éteinte, la proposition est aussitôt validée par
 * son auteur (`ProposalOutcomes`) et ne sonne pas la cloche « proposition
 * neuve ». Rend la proposition, appliquée ou en attente. Une fois par intention.
 *
 * @throws {ProposalPreviewRefusedError} @throws {ProposalSeenChangedError}
 * @throws {ProposalAlreadyPendingError} @throws {AdjustmentReasonInvalidError}
 * @throws les refus de la porte du prix sur la saisie (article inconnu, réservé…).
 * @throws {DraftNotOpenError} @throws {DraftChangedConcurrentlyError}
 * @throws {DraftOfAnotherGestureError} le brouillon nommé.
 */
@CommandHandler(ProposeDeliveredSupplementCommand)
export class ProposeDeliveredSupplementHandler implements ICommandHandler<
  ProposeDeliveredSupplementCommand,
  ProposalOutcome
> {
  constructor(
    private readonly executors: AdjustmentGestureExecutors,
    private readonly proposals: AdjustmentProposalRepository,
    private readonly numbers: OrderNumberReader,
    private readonly bell: ProposalBell,
    private readonly outcomes: ProposalOutcomes,
    private readonly drafts: ProposalDrafts,
    private readonly events: DomainEventPublisher,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ProposeDeliveredSupplementCommand): Promise<ProposalOutcome> {
    const sealed = await this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: PROPOSE_DELIVERED_SUPPLEMENT_GESTURE,
        subject: intentSubject(
          command.orderId,
          command.lines,
          command.reasonCode,
          command.reasonText.trim(),
          command.seen,
          // Sans brouillon, l'empreinte d'avant lui : une intention scellée se rejoue.
          ...(command.draft === null ? [] : [command.draft]),
        ),
      },
      SEALED_PROPOSAL_REPLAY,
      (seal) => this.propose(command, seal),
    );
    return this.outcomes.conclude(sealed, command.staffUserId, command.intentKey);
  }

  private async propose(
    command: ProposeDeliveredSupplementCommand,
    seal: (sealed: SealedProposal) => Promise<void>,
  ): Promise<SealedProposal> {
    const executor = this.executors.of(GESTURE);
    const payload = executor.readPayload({
      lines: command.lines.map(({ sku, quantity, saleUnit }) => ({ sku, quantity, saleUnit })),
    });
    const seen = executor.readSeen({
      totalHtCents: command.seen.totalHtCents,
      totalCents: command.seen.totalCents,
      unitPrices: command.seen.unitPrices.map(({ sku, unitPriceMillicents }) => ({
        sku,
        unitPriceMillicents,
      })),
    });
    const reason = executor.reasonOf(command.reasonCode, command.reasonText);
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
      if (command.draft !== null) {
        await this.drafts.markProposed(command.draft, {
          proposalId: proposal.id,
          gesture: GESTURE,
          orderId: command.orderId,
          staffId: command.staffUserId,
          at: proposedAt,
        });
      }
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
