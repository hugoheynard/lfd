import type { SubstitutionSeenView } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { OrderNotFoundError } from "../../../../orders/domain/errors/order-errors.js";
import { OrderNumberReader } from "../../../../orders/domain/ports/order-number.reader.js";
import { CREATED_ID_REPLAY } from "../../../application/created-id-replay.js";
import {
  AdjustmentProposal,
  type GestureDocument,
} from "../../domain/entities/adjustment-proposal.js";
import {
  ProposalPreviewRefusedError,
  ProposalSeenChangedError,
} from "../../domain/errors/proposal-errors.js";
import { ProposalProposedEvent } from "../../domain/events/proposal.events.js";
import { AdjustmentProposalRepository } from "../../domain/ports/adjustment-proposal.repository.js";
import { sameDocument } from "../../domain/services/gesture-documents.js";
import { AdjustmentGestureExecutors } from "../gestures/adjustment-gesture-executors.js";
import { ProposalBell } from "../services/proposal-bell.js";
import { ProposalDrafts } from "../services/proposal-drafts.js";
import { ProposeSubstitutionCommand } from "./propose-substitution.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const PROPOSE_SUBSTITUTION_GESTURE = "accounting.adjustments.propose-substitution";

/** La valeur du geste au registre des exécuteurs, et au CHECK de la proposition. */
const GESTURE = "substitution";

/**
 * **Proposer le remplacement d'un article** (`le-pointage-et-les-rattrapages.md`, partie 7), sur la mécanique du complément. Hors transaction : la
 * demande lue par le schéma du geste, le motif jugé, l'aperçu refait par les
 * bons de livraison — un refus est dit tel quel, et un `seen` qui n'est plus
 * celui de l'aperçu refuse. Puis une transaction : la proposition écrite (une
 * seule vivante par commande), son brouillon passé « proposé » quand elle en
 * vient (sur la dernière révision), le fait au journal, l'intention scellée.
 * La cloche de la validation sonne après la validation de la transaction.
 *
 * Rend l'identifiant de la proposition. Une fois par intention.
 *
 * @throws {ProposalPreviewRefusedError} @throws {ProposalSeenChangedError}
 * @throws {ProposalAlreadyPendingError} @throws {AdjustmentReasonInvalidError}
 * @throws {DraftNotOpenError} @throws {DraftChangedConcurrentlyError}
 * @throws {DraftOfAnotherGestureError} le brouillon nommé.
 * @throws les refus de la porte du prix sur le remplaçant (article inconnu, réservé…).
 */
@CommandHandler(ProposeSubstitutionCommand)
export class ProposeSubstitutionHandler implements ICommandHandler<
  ProposeSubstitutionCommand,
  string
> {
  constructor(
    private readonly executors: AdjustmentGestureExecutors,
    private readonly proposals: AdjustmentProposalRepository,
    private readonly numbers: OrderNumberReader,
    private readonly bell: ProposalBell,
    private readonly drafts: ProposalDrafts,
    private readonly events: DomainEventPublisher,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ProposeSubstitutionCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: PROPOSE_SUBSTITUTION_GESTURE,
        subject: intentSubject(
          command.orderId,
          command.articles,
          command.pricing,
          command.reasonCode,
          command.reasonText.trim(),
          command.seen,
          // Sans brouillon, l'empreinte d'avant lui : une intention scellée se rejoue.
          ...(command.draft === null ? [] : [command.draft]),
        ),
      },
      CREATED_ID_REPLAY,
      (seal) => this.propose(command, seal),
    );
  }

  private async propose(
    command: ProposeSubstitutionCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const executor = this.executors.of(GESTURE);
    const payload = executor.readPayload({
      lines: command.articles.lines.map(({ replaced, replacement }) => ({
        replaced: { sku: replaced.sku, quantity: replaced.quantity },
        replacement: {
          sku: replacement.sku,
          quantity: replacement.quantity,
          saleUnit: replacement.saleUnit,
        },
      })),
      pricing: command.pricing,
    });
    const seen = executor.readSeen(seenDocumentOf(command.seen));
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
      this.bell.ringAfterCommit(proposal, proposedAt);
      await seal(proposal.id);
      return proposal.id;
    });
  }
}

/** `seen` reçu de l'écran, en document de geste. */
function seenDocumentOf(seen: SubstitutionSeenView): GestureDocument {
  return {
    correction: { ...seen.correction },
    supplement: {
      totalHtCents: seen.supplement.totalHtCents,
      totalCents: seen.supplement.totalCents,
      unitPrices: seen.supplement.unitPrices.map(({ sku, unitPriceMillicents }) => ({
        sku,
        unitPriceMillicents,
      })),
    },
    ceilingCents: seen.ceilingCents,
    pricing: seen.pricing,
  };
}
