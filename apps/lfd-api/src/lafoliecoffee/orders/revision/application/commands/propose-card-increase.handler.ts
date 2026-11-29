import type { CardComplementPaymentView } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import {
  type CardPaymentLabel,
  type CardPaymentPreparation,
  CardPayments,
  type PreparedCardPayment,
} from "../../../../../payment/channels/requests/index.js";
import { OrderInscriptionReader } from "../../../../../production/channels/commerce/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { CardIncreaseProposal } from "../../domain/entities/card-increase-proposal.js";
import type {
  OrderRevisionToSave,
  RevisableOrder,
  RevisionActor,
} from "../../domain/entities/order-revision.js";
import {
  CardIncreaseAlreadyProposedError,
  CardIncreaseOnShelfOrderError,
} from "../../domain/errors/card-increase-proposal-errors.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { shownOnceReplay } from "../../../../../platform/intent/shown-once-replay.js";
import { customerIntentActor } from "../../../../../platform/intent/customer-intent-actor.js";
import { OrderNotFoundError } from "../../../domain/errors/order-errors.js";
import {
  OrderNotRevisableError,
  OrderRevisedElsewhereError,
} from "../../domain/errors/order-revision-errors.js";
import { CardIncreaseProposalRepository } from "../../domain/ports/card-increase-proposal.repository.js";
import { OrderRevisionRepository } from "../../domain/ports/order-revision.repository.js";
import { ensureTotalSeen } from "../../../domain/services/seen-total.js";
import { CardIncreaseAbandonment } from "../services/card-increase-abandonment.js";
import { increaseProposedFact } from "../services/card-increase-facts.js";
import {
  ORDER_CARD_SUBJECT_TYPE,
  orderCardSubject,
  orderCardTag,
} from "../../../application/services/order-card-subject.js";
import {
  orderCardChannelOf,
  orderCardLabel,
  orderCardPayer,
} from "../../../application/services/order-card-label.js";
import { OrderRecipientReader } from "../../../domain/ports/order-recipient.reader.js";
import { OrderRevising } from "../services/order-revising.service.js";
import { RevisionCutoffs } from "../services/revision-cutoffs.js";
import { RevisionWall } from "../services/revision-wall.js";
import { ProposeCardIncreaseCommand } from "./propose-card-increase.command.js";
import { takenFromShelf } from "../../../domain/value-objects/order-supply.js";

/** Ce que l'étape hors verrou a établi, et que la transaction rejuge. */
interface ProposedFrame {
  readonly revision: OrderRevisionToSave;
  readonly released: CardIncreaseProposal | null;
  readonly prepared: PreparedCardPayment;
  /** L'heure limite la plus proche des deux journées, ou `null` (Q1). */
  readonly cutoff: Date | null;
}

/**
 * **Demander une hausse payée par carte** (doc
 * `documentation/commandes/modification/modifier-une-commande.md`, §2.7.3), dans
 * l'ordre exact du plan :
 *
 * 1. Hors verrou, comme M1 : le mur, la révision corrigée (R7), hors stock
 *    (R1), `ensureRevisable` (chemin `revise`, R2 ter), la recomposition —
 *    l'agrégat exige `card_complement`, sinon refus nommé (R2 bis, R15) —,
 *    puis le total vu (R14) avant toute préparation.
 * 2. Le remplacement (R5) : un projet du même auteur qui attend son paiement
 *    voit son intention annulée, hors transaction ; un autre auteur refuse.
 * 3. L'intention du complément préparée hors transaction.
 * 4. La transaction : `orders` verrouillée, R7 et la règle rejugées, la
 *    journée non inscrite (lue au fournil, sans rien inscrire), l'ancien
 *    projet abandonné par une écriture conditionnée (rien d'écrit ⇒ refus),
 *    le paiement rattaché (`complement`), le nouveau projet, le journal.
 * 5. Un échec ⇒ l'intention rendue (`release`).
 * 6. La réponse : de quoi monter le formulaire de carte.
 *
 * **Une fois par intention**, scellée dans la transaction de l'étape 4 : le
 * registre ne garde que l'id du projet, jamais la clé du paiement, et un
 * rejeu de la même clé reçoit `CardIncreaseAlreadyProposedError` (409), sans
 * second paiement préparé.
 */
/** Le nom stable du geste, dans le registre des intentions. */
const PROPOSE_GESTURE = "orders.propose-card-increase";

/** Seul l'id du projet est gardé, jamais la clé du paiement. */
const PROPOSED_REPLAY = shownOnceReplay<CardComplementPaymentView>(
  (view) => ({ proposalId: view.proposalId }),
  () => new CardIncreaseAlreadyProposedError(),
);

@CommandHandler(ProposeCardIncreaseCommand)
export class ProposeCardIncreaseHandler implements ICommandHandler<
  ProposeCardIncreaseCommand,
  CardComplementPaymentView
> {
  constructor(
    private readonly wall: RevisionWall,
    private readonly revising: OrderRevising,
    private readonly revisions: OrderRevisionRepository,
    private readonly inscriptions: OrderInscriptionReader,
    private readonly abandonment: CardIncreaseAbandonment,
    private readonly proposals: CardIncreaseProposalRepository,
    private readonly cards: CardPayments,
    private readonly cutoffs: RevisionCutoffs,
    private readonly journal: Journal,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
    private readonly recipients: OrderRecipientReader,
  ) {}

  /** @throws {CardIncreaseAlreadyProposedError} la même clé a déjà préparé ce complément. */
  execute(command: ProposeCardIncreaseCommand): Promise<CardComplementPaymentView> {
    return this.intents.runSealed(
      {
        actorId: intentActorOf(command.actor),
        key: command.intentKey,
        gesture: PROPOSE_GESTURE,
        subject: intentSubject(
          command.orderId,
          command.expectedRevision,
          command.content,
          command.expectedTotalCents,
        ),
      },
      PROPOSED_REPLAY,
      (seal) => this.propose(command, seal),
    );
  }

  private async propose(
    command: ProposeCardIncreaseCommand,
    seal: (view: CardComplementPaymentView) => Promise<void>,
  ): Promise<CardComplementPaymentView> {
    const current = await this.wall.find(command.orderId, command.actor);
    const revision = await this.composed(current, command);
    // L'heure limite qui borne le délai de paiement (Q1), limites consignées écartées.
    const cutoff = await this.cutoffs.paymentCutoff(current, command.content, this.clock.now());
    const released = await this.abandonment.releaseForReplacement(current.orderId, command.actor);
    const preparation = await this.cards.prepare(
      ORDER_CARD_SUBJECT_TYPE,
      revision.totalAfterCents - revision.totalBeforeCents,
      orderCardTag(current.companyId),
      await this.labelOf(current, command.actor),
    );
    const frame = { revision, released, prepared: preparation.prepared, cutoff };
    try {
      return await this.unitOfWork.run(async () => {
        const view = viewOf(await this.record(command, frame), preparation);
        await seal(view);
        return view;
      });
    } catch (error) {
      await this.cards.release(preparation.prepared);
      throw error;
    }
  }

  /** Le libellé du complément : la commande existe, son numéro aussi. */
  private async labelOf(current: RevisableOrder, actor: RevisionActor): Promise<CardPaymentLabel> {
    return orderCardLabel({
      channel: orderCardChannelOf(current.companyId),
      kind: "complement",
      orderId: current.orderId,
      orderNumber: current.orderNumber,
      payer: await orderCardPayer(this.recipients, payerOf(actor, current)),
    });
  }

  /** Étape 1 : tous les refus avant le prestataire, le règlement avant le total vu (R15). */
  private async composed(
    current: RevisableOrder,
    command: ProposeCardIncreaseCommand,
  ): Promise<OrderRevisionToSave> {
    ensureExpected(current, command.expectedRevision);
    if (takenFromShelf(current.supply)) {
      throw new CardIncreaseOnShelfOrderError(current.orderId);
    }
    await this.revising.ensureRevisable(current, command.actor.kind, "revise");
    const { revision } = await this.revising.compose(current, command.content, command.actor, {
      requireChange: true,
      decidedAt: this.clock.now(),
      expected: "card_complement",
    });
    ensureTotalSeen(revision.totalAfterCents, command.expectedTotalCents);
    return revision;
  }

  /** Étape 4, sous le verrou `orders`, puis le projet, puis `card-payment` (§2.3). */
  private async record(
    command: ProposeCardIncreaseCommand,
    frame: ProposedFrame,
  ): Promise<CardIncreaseProposal> {
    const locked = await this.revisions.lock(command.orderId);
    if (locked === null) {
      throw new OrderNotFoundError(command.orderId);
    }
    ensureExpected(locked, command.expectedRevision);
    await this.revising.ensureRevisable(locked, command.actor.kind, "revise");
    await this.ensureNotInscribed(locked);
    const label = { orderId: locked.orderId, orderNumber: locked.orderNumber };
    await this.abandonment.replaceLocked(frame.released, label);
    const attached = await this.cards.attach(
      orderCardSubject(locked.orderId),
      frame.prepared,
      "complement",
    );
    const proposal = CardIncreaseProposal.propose({
      id: this.ids.next(),
      orderId: locked.orderId,
      baseRevision: locked.revision,
      content: { ...command.content },
      // Le jour de décision est `created_at` (§2.6) : les règles n'en portent que l'auteur.
      rules: { rulesOf: command.actor.kind },
      totalBeforeCents: frame.revision.totalBeforeCents,
      targetTotalCents: frame.revision.totalAfterCents,
      author: command.actor,
      paymentId: attached.paymentId,
      now: this.clock.now(),
      cutoff: frame.cutoff,
    });
    await this.proposals.save(proposal);
    await this.journal.append(increaseProposedFact(proposal, label));
    return proposal;
  }

  /** La journée lue au guichet du fournil, sans rien inscrire : inscrite, la hausse est refusée (R1). */
  private async ensureNotInscribed(order: RevisableOrder): Promise<void> {
    const day = await this.inscriptions.inscribedDayOf(order.orderId);
    if (day !== null) {
      throw new OrderNotRevisableError(order.orderId, { kind: "inscribed", day });
    }
  }
}

/** L'acteur de l'intention : le client résolu en base, ou la fiche du staff. */
function intentActorOf(actor: RevisionActor): string {
  return actor.kind === "customer" ? customerIntentActor(actor.userId) : actor.staffId;
}

/**
 * Qui paie le complément (le-pointage-stripe.md, § 7) : le client connecté
 * qui le demande ; demandé par le staff, le porteur de la commande.
 */
function payerOf(actor: RevisionActor, order: RevisableOrder): string {
  return actor.kind === "customer" ? actor.userId : order.placedByUserId;
}

/** R7 : la hausse porte la révision qu'elle corrige. */
function ensureExpected(order: RevisableOrder, expectedRevision: number): void {
  if (order.revision !== expectedRevision) {
    throw new OrderRevisedElsewhereError(order.orderId, expectedRevision);
  }
}

function viewOf(
  proposal: CardIncreaseProposal,
  preparation: CardPaymentPreparation,
): CardComplementPaymentView {
  return {
    proposalId: proposal.id,
    complementCents: proposal.complementCents,
    collection: preparation.collection,
    expiresAt: proposal.toPersistence().expiresAt.toISOString(),
  };
}
