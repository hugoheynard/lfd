import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { CardRefunds } from "../../../../payment/channels/requests/index.js";
import { PurchaseLocks } from "../../purchase/application/purchase-locks.js";
import type { Purchase } from "../../purchase/domain/purchase.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import { PurchaseTicketsReader } from "../domain/ports/purchase-tickets.reader.js";
import { RefundCreditNotes } from "../domain/ports/refund-credit-notes.js";
import { RefundDecisionRepository } from "../domain/ports/refund-decision.repository.js";
import { WholePurchaseRefunds } from "../domain/ports/whole-purchase-refunds.reader.js";
import {
  RefundDecision,
  type PurchasedTicket,
  type TicketRefundReason,
} from "../domain/refund-decision.js";
import { InvalidRefundDecisionError } from "../domain/refund-errors.js";
import { RefundedTickets } from "./refunded-tickets.js";

/** Ce que l'équipe demande : des billets d'une commande, ou rien pour une commande sans billets. */
export interface RefundOrder {
  readonly purchaseId: string;
  readonly ticketIds: readonly string[];
  readonly staffUserId: string;
  readonly at: Date;
  /** `team_gesture` par défaut ; `buyer_request` quand l'équipe valide des demandes. */
  readonly reason?: TicketRefundReason;
}

/** Une commande d'une soirée annulée, que l'exécuteur rembourse au nom de qui a validé. */
export interface CancellationRefundOrder {
  readonly purchaseId: string;
  readonly eventCancellationId: string;
  readonly decidedBy: string;
  readonly at: Date;
}

/** Une annonce vendue, vue de qui rembourse son vendeur. */
export interface SoldListing {
  readonly listingId: string;
  readonly ticketId: string;
  /** La commande du vendeur. */
  readonly purchaseId: string;
  readonly dueCents: number;
}

/** La décision écrite, et le repère de son événement pour le journal. */
export interface RefundMade {
  readonly decision: RefundDecision;
  readonly eventNumber: string;
}

/** La nature d'un remboursement de billets chez `payment` : la vente n'a pas lieu. */
const RETURN = "return";

/**
 * **Rembourser une commande** (`plan-e5.md`, § 6.2 et § 12.5), dans la
 * transaction de l'appelant. L'ordre des verrous est celui du § 6.0 :
 * l'événement en partage, la commande, puis les billets et la jauge, enfin
 * `payment`, qui reprend le sujet (idempotent) et verrouille son paiement.
 *
 * Billets annulés → demande à `payment` → décision écrite avec ses demandes
 * → l'avoir, si la commande est facturée (`plan-e5.md`, § 12.5). Un refus à
 * n'importe quelle étape défait tout : rien n'est annulé, rien ne part, aucun
 * numéro n'est pris. L'argent ne part qu'après le commit (l'exécuteur de
 * `payment`). L'avoir vient après la décision parce qu'il la désigne (clé
 * étrangère) ; il prend le compteur de numérotation de la société en
 * dernier, après tous les verrous de la billetterie.
 *
 * - Des billets : `requestAmount`, du montant exact des billets rendus — jamais
 *   le reste, qui rendrait aussi les billets encore valides. `payment` déduit
 *   les demandes ouvertes : deux gestes ne rendent jamais deux fois le même euro.
 * - Une commande payée sans place : `requestRemainder`, tout l'encaissé est dû.
 */
@Injectable()
export class PurchaseRefunds {
  constructor(
    private readonly locks: PurchaseLocks,
    private readonly purchaseTickets: PurchaseTicketsReader,
    private readonly refundedTickets: RefundedTickets,
    private readonly refunds: CardRefunds,
    private readonly decisions: RefundDecisionRepository,
    private readonly wholeRefunds: WholePurchaseRefunds,
    private readonly creditNotes: RefundCreditNotes,
    private readonly ids: IdGenerator,
  ) {}

  /**
   * @throws {PurchaseNotFoundError} la commande n'existe pas.
   * @throws {PurchaseNotRefundableError} rien à rendre par ce geste.
   * @throws {RefundTicketNotInPurchaseError} un billet demandé n'est pas de la commande.
   * @throws {TicketAlreadyRefundedError} un billet est déjà remboursé.
   * @throws {TicketAlreadyUsedError} un billet est entré.
   * @throws {RefundTicketsChangedError} un billet a changé pendant le geste.
   */
  async refund(order: RefundOrder): Promise<RefundMade> {
    const { purchaseId, ticketIds, staffUserId, at } = order;
    const { purchase, event } = await this.locks.lock(purchaseId);
    const { legalEntityId, eventId, state } = purchase.snapshot();
    const { tickets, refunded } = await this.purchaseTickets.ofPurchase(purchaseId, legalEntityId);
    const decision = RefundDecision.decide({
      id: this.ids.next(),
      purchase: {
        id: purchaseId,
        legalEntityId,
        eventId,
        state,
        wholeRefunded: await this.wholeRefunds.isWholePurchaseRefunded(purchaseId),
      },
      tickets: tickets.map((ticket) => purchasedTicketOf(ticket, refunded)),
      ticketIds,
      decidedBy: staffUserId,
      at,
      ...(order.reason === undefined ? {} : { reason: order.reason }),
    });
    await this.refundedTickets.cancel(
      tickets.filter(({ id }) => decision.ticketIds.includes(id)),
      at,
    );
    await this.write(purchase, decision, staffUserId, at);
    return { decision, eventNumber: event.number };
  }

  /**
   * **L'exécuteur d'une soirée annulée** (`plan-e5.md`, § 6.4) rembourse une
   * commande : tous ses billets qui se rendent encore, jugés sous le verrou —
   * un billet entré ou déjà rendu par une décision reste où il est. Les billets
   * valides passent annulés avec leur soirée. `null` : rien ne se rend plus.
   *
   * @throws {PurchaseNotFoundError} la commande n'existe pas.
   * @throws {PurchaseNotRefundableError} la commande n'est plus payée.
   * @throws {RefundTicketsChangedError} un billet a changé pendant le geste.
   */
  async refundForCancellation(order: CancellationRefundOrder): Promise<RefundMade | null> {
    const { purchaseId, eventCancellationId, decidedBy, at } = order;
    const { purchase, event } = await this.locks.lock(purchaseId);
    const { legalEntityId, eventId, state } = purchase.snapshot();
    const { tickets, refunded } = await this.purchaseTickets.ofPurchase(purchaseId, legalEntityId);
    const decision = RefundDecision.forEventCancellation({
      id: this.ids.next(),
      purchase: {
        id: purchaseId,
        legalEntityId,
        eventId,
        state,
        wholeRefunded: await this.wholeRefunds.isWholePurchaseRefunded(purchaseId),
      },
      tickets: tickets.map((ticket) => purchasedTicketOf(ticket, refunded)),
      eventCancellationId,
      decidedBy,
      at,
    });
    if (decision === null) {
      return null;
    }
    await this.refundedTickets.cancelWithEvent(
      tickets.filter(({ id }) => decision.ticketIds.includes(id)),
      at,
    );
    await this.write(purchase, decision, decidedBy, at);
    return { decision, eventNumber: event.number };
  }

  /**
   * **Le vendeur d'un billet revendu** (`plan-e6.md`, § 6.5) : le montant figé à
   * la vente, sur la carte qui a payé son billet. `null` : déjà fait, ou sa
   * commande est déjà rendue autrement — plus rien ne lui est dû.
   *
   * @throws {PurchaseNotFoundError} la commande du vendeur n'existe pas.
   */
  async refundResale(sold: SoldListing, at: Date): Promise<RefundMade | null> {
    const { purchase, event } = await this.locks.lock(sold.purchaseId);
    const { id, legalEntityId, eventId, state } = purchase.snapshot();
    const { tickets, refunded } = await this.purchaseTickets.ofPurchase(id, legalEntityId);
    const ticket = tickets.find((candidate) => candidate.id === sold.ticketId);
    if (ticket === undefined) {
      throw new InvalidRefundDecisionError(
        `Le billet revendu ${sold.ticketId} n'est pas de la commande de son vendeur.`,
      );
    }
    const wholeRefunded = await this.wholeRefunds.isWholePurchaseRefunded(id);
    if (refunded.has(ticket.id) || state !== "paid" || wholeRefunded) {
      return null;
    }
    const decision = RefundDecision.forResale({
      id: this.ids.next(),
      purchase: { id, legalEntityId, eventId, state, wholeRefunded },
      ticket: purchasedTicketOf(ticket, refunded),
      resaleListingId: sold.listingId,
      dueCents: sold.dueCents,
      at,
    });
    await this.write(purchase, decision, null, at);
    return { decision, eventNumber: event.number };
  }

  /**
   * La demande à `payment`, puis la décision avec ses demandes — une pièce ne
   * se complète pas —, puis son avoir.
   */
  private async write(
    purchase: Purchase,
    decision: RefundDecision,
    by: string | null,
    at: Date,
  ): Promise<void> {
    decision.recordRequests(await this.requestMoney(purchase, decision, by));
    await this.decisions.add(decision);
    const { purchaseId, legalEntityId, reason } = decision.snapshot();
    await this.creditNotes.creditDecision({
      purchaseId,
      legalEntityId,
      decisionId: decision.id,
      amount: decision.rendersRemainder ? "remainder" : decision.amountCents,
      reason,
      at,
    });
  }

  /** Les demandes créées chez `payment` ; aucune pour des billets rendus à zéro euro. */
  private async requestMoney(
    purchase: Purchase,
    decision: RefundDecision,
    staffUserId: string | null,
  ): Promise<readonly string[]> {
    const { cardPaymentId: paymentId } = purchase.snapshot();
    if (paymentId === null) {
      throw new InvalidRefundDecisionError("Une commande payée a son paiement rattaché.");
    }
    const reason = decision.snapshot().reason;
    if (decision.rendersRemainder) {
      const made = await this.refunds.requestRemainder(
        { paymentId },
        { nature: RETURN, reason, schedule: "now", requestedBy: staffUserId },
      );
      return made.map(({ requestId }) => requestId);
    }
    if (decision.amountCents === 0) {
      return [];
    }
    const made = await this.refunds.requestAmount({
      paymentId,
      amountCents: decision.amountCents,
      nature: RETURN,
      reason,
      requestedBy: staffUserId,
    });
    return [made.requestId];
  }
}

/** Le billet tel que la décision le juge : son prix payé et son taux, imprimés. */
export function purchasedTicketOf(ticket: Ticket, refunded: ReadonlySet<string>): PurchasedTicket {
  const { id, state, cancellationReason, print } = ticket.snapshot();
  return {
    id,
    state,
    cancellationReason,
    priceCents: print.priceCents,
    vatRatePercent: print.vatRatePercent ?? null,
    refunded: refunded.has(id),
  };
}
