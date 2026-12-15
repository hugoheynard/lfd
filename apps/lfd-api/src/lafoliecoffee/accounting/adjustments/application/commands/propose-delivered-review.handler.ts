import type {
  DeliveredReviewGesturePayload,
  DeliveredReviewInputPayload,
  DeliveredReviewLineReasonPayload,
  DeliveredReviewSeenView,
} from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { OrderNotFoundError } from "../../../../orders/domain/errors/order-errors.js";
import { OrderNumberReader } from "../../../../orders/domain/ports/order-number.reader.js";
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
import {
  ProposalOutcomes,
  SEALED_PROPOSAL_REPLAY,
  type ProposalOutcome,
  type SealedProposal,
} from "../services/proposal-outcomes.js";
import { ProposalDrafts } from "../services/proposal-drafts.js";
import { GestureRightMissingError } from "../../domain/errors/gesture-right-errors.js";
import { ProposeDeliveredReviewCommand } from "./propose-delivered-review.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
export const PROPOSE_DELIVERED_REVIEW_GESTURE = "accounting.adjustments.propose-delivered-review";

/** La valeur du geste au registre des exécuteurs, et au CHECK de la proposition. */
const GESTURE = "delivered_review";

/**
 * **Proposer « Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`, §§ 2.6
 * à 2.10) : une seule proposition pour le livré corrigé, les remplacements et
 * les articles en plus. Hors transaction : la demande lue par le schéma du
 * geste, le motif commun et les motifs propres jugés, l'aperçu refait par les
 * bons de livraison — un refus est dit tel quel, et un `seen` qui n'est plus
 * celui de l'aperçu refuse. Puis une transaction : la proposition écrite (une
 * seule vivante par commande), son brouillon passé « proposé », le fait au
 * journal, l'intention scellée.
 *
 * Validation à quatre yeux éteinte, la proposition est aussitôt validée par
 * son auteur (`ProposalOutcomes`) et ne sonne pas la cloche « proposition
 * neuve ». Rend la proposition, appliquée ou en attente. Une fois par intention.
 *
 * @throws {ProposalPreviewRefusedError} @throws {ProposalSeenChangedError}
 * @throws {ProposalAlreadyPendingError} @throws {AdjustmentReasonInvalidError}
 * @throws {DeliveredReviewInputInvalidError} la saisie se contredit.
 * @throws {DraftNotOpenError} @throws {DraftChangedConcurrentlyError}
 * @throws {DraftOfAnotherGestureError} le brouillon nommé.
 * @throws {GestureRightMissingError} les gestes du bon changeraient, sans le droit de le faire.
 */
@CommandHandler(ProposeDeliveredReviewCommand)
export class ProposeDeliveredReviewHandler implements ICommandHandler<
  ProposeDeliveredReviewCommand,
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

  async execute(command: ProposeDeliveredReviewCommand): Promise<ProposalOutcome> {
    const sealed = await this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: PROPOSE_DELIVERED_REVIEW_GESTURE,
        subject: intentSubject(
          command.orderId,
          command.review,
          command.reasonCode,
          command.reasonText.trim(),
          command.seen,
          // Sans brouillon, l'empreinte d'avant lui : une intention scellée se rejoue.
          ...(command.draft === null ? [] : [command.draft]),
          // Sans reprise, l'empreinte d'avant elle.
          ...(command.takenOverDrafts.length === 0 ? [] : [command.takenOverDrafts]),
        ),
      },
      SEALED_PROPOSAL_REPLAY,
      (seal) => this.propose(command, seal),
    );
    return this.outcomes.conclude(sealed, command.staffUserId, command.intentKey);
  }

  private async propose(
    command: ProposeDeliveredReviewCommand,
    seal: (sealed: SealedProposal) => Promise<void>,
  ): Promise<SealedProposal> {
    const executor = this.executors.of(GESTURE);
    const payload = executor.readPayload(documentOf(command.review));
    // Les motifs propres se jugent avant l'aperçu : un « Autre » sans texte refuse tout de suite.
    executor.lineReasonsOf(payload);
    const seen = executor.readSeen(seenDocumentOf(command.seen));
    const reason = executor.reasonOf(command.reasonCode, command.reasonText);
    const preview = await executor.preview(command.orderId, payload);
    if (preview.kind === "refused") {
      throw new ProposalPreviewRefusedError(preview.code, preview.message);
    }
    if (!sameDocument(preview.seen, seen)) {
      throw new ProposalSeenChangedError();
    }
    // Sur l'écart avec l'état vivant, que `seen` dit : retirer un geste n'en
    // porte plus aucun, et renvoyer ceux en place n'en change aucun.
    if (executor.changesGestures(seen) && !command.mayGesture) {
      throw new GestureRightMissingError();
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
      await this.drafts.closeTakenOver(command.takenOverDrafts, {
        orderId: command.orderId,
        staffId: command.staffUserId,
        at: proposedAt,
      });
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

/** La saisie reçue, en document de geste : un motif propre absent se range `null`. */
function documentOf(review: DeliveredReviewInputPayload): GestureDocument {
  const reasonOf = (reason: DeliveredReviewLineReasonPayload | null) => ({
    reason: reason === null ? null : { code: reason.code, text: reason.text },
  });
  return {
    corrections: review.corrections.map((line) => ({
      sku: line.sku,
      delivered: line.delivered,
      ...reasonOf(line.reason),
    })),
    replacements: review.replacements.map((line) => ({
      replacedSku: line.replacedSku,
      // `null` : les manquants se déduisent du livré, au jugement.
      replacedQuantity: line.replacedQuantity,
      replacementSku: line.replacementSku,
      replacementQuantity: line.replacementQuantity,
      replacementSaleUnit: line.replacementSaleUnit,
      originalKept: line.originalKept,
      pricing: line.pricing,
      ...reasonOf(line.reason),
    })),
    extras: review.extras.map((line) => ({
      sku: line.sku,
      quantity: line.quantity,
      saleUnit: line.saleUnit,
      ...reasonOf(line.reason),
    })),
    // Absents, ils le restent : le document d'une revue sans geste ne change pas.
    // Une liste VIDE se range : elle veut dire « retirer tous les gestes ».
    ...(review.noteGestures === undefined
      ? {}
      : { noteGestures: review.noteGestures.map(gestureDocumentOf) }),
    ...(review.movedGestureOrders === undefined
      ? {}
      : { movedGestureOrders: [...review.movedGestureOrders] }),
    // L'ancien champ, gardé tel quel : l'exécuteur le refuse avec sa phrase.
    ...(review.gestures === undefined ? {} : { gestures: review.gestures.map(gestureDocumentOf) }),
    replacementPricing: review.replacementPricing,
  };
}

function gestureDocumentOf(line: DeliveredReviewGesturePayload) {
  return {
    sku: line.sku,
    quantity: line.quantity,
    mode: line.mode,
    value: line.value,
    reasonCode: line.reasonCode,
    reasonNote: line.reasonNote,
  };
}

/** `seen` reçu de l'écran, en document de geste. */
function seenDocumentOf(seen: DeliveredReviewSeenView): GestureDocument {
  return {
    correction: seen.correction === null ? null : { ...seen.correction },
    supplement: supplementSeenDocumentOf(seen.supplement),
    extrasSupplement: supplementSeenDocumentOf(seen.extrasSupplement),
    gestureSupplement: supplementSeenDocumentOf(seen.gestureSupplement),
    ...(seen.noteGestures === undefined
      ? {}
      : {
          noteGestures: {
            before: seen.noteGestures.before.map((gesture) => ({ ...gesture })),
            after: seen.noteGestures.after.map((gesture) => ({ ...gesture })),
          },
        }),
    ...(seen.movedGestureOrders === undefined
      ? {}
      : { movedGestureOrders: seen.movedGestureOrders.map((order) => ({ ...order })) }),
    ceilingCents: seen.ceilingCents,
    replacementPricing: seen.replacementPricing,
  };
}

/** Un complément vu, en document plat ; `null` : aucun. */
function supplementSeenDocumentOf(
  seen: {
    readonly totalHtCents: number;
    readonly totalCents: number;
    readonly unitPrices: readonly { readonly sku: string; readonly unitPriceMillicents: number }[];
  } | null,
) {
  return seen === null
    ? null
    : {
        totalHtCents: seen.totalHtCents,
        totalCents: seen.totalCents,
        unitPrices: seen.unitPrices.map(({ sku, unitPriceMillicents }) => ({
          sku,
          unitPriceMillicents,
        })),
      };
}
