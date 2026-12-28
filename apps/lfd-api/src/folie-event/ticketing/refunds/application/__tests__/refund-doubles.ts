import {
  type AmountRefundRequest,
  CardRefunds,
  type CardRefundTarget,
  type RemainderRefundRequest,
  type RequestedCardRefund,
} from "../../../../../payment/channels/requests/index.js";
import type { Ticket } from "../../../tickets/domain/ticket.js";
import type { OrderRefund, OrderRefundSnapshot } from "../../domain/order-refund.js";
import { OrderRefundProjection } from "../../domain/ports/order-refund.projection.js";
import { WholePurchaseRefunds } from "../../domain/ports/whole-purchase-refunds.reader.js";
import {
  PurchaseTicketsReader,
  type PurchaseTickets,
} from "../../domain/ports/purchase-tickets.reader.js";
import { RefundDecisionRepository } from "../../domain/ports/refund-decision.repository.js";
import {
  RefundCreditNotes,
  type CreditedDecision,
} from "../../domain/ports/refund-credit-notes.js";
import type { RefundDecision, RefundDecisionSnapshot } from "../../domain/refund-decision.js";

/** La projection, en mémoire : une ligne par commande, la dernière issue gagne. */
export class RecordedRefunds extends OrderRefundProjection {
  readonly rows = new Map<string, OrderRefundSnapshot>();

  record(refund: OrderRefund): Promise<void> {
    const row = refund.snapshot();
    this.rows.set(row.purchaseId, row);
    return Promise.resolve();
  }
}

/** Les commandes qu'une décision rembourse en entier. */
export class WholeRefunds extends WholePurchaseRefunds {
  readonly purchases = new Set<string>();

  isWholePurchaseRefunded(purchaseId: string): Promise<boolean> {
    return Promise.resolve(this.purchases.has(purchaseId));
  }
}

/** Les décisions écrites, et les billets qu'elles ont rendus — comme `refund_decision_line_ticket_key`. */
export class Decisions extends RefundDecisionRepository {
  readonly rows: RefundDecisionSnapshot[] = [];

  add(decision: RefundDecision): Promise<void> {
    const row = decision.snapshot();
    const taken = new Set(this.rows.flatMap(({ lines }) => lines.map(({ ticketId }) => ticketId)));
    if (row.lines.some(({ ticketId }) => taken.has(ticketId))) {
      return Promise.reject(new RangeError("refund_decision_line_ticket_key"));
    }
    this.rows.push(row);
    return Promise.resolve();
  }
}

/** Les billets d'une commande lus dans le double des billets ; rendus : ceux des décisions. */
export class PurchaseTicketsFromRows extends PurchaseTicketsReader {
  constructor(
    private readonly tickets: { readonly rows: readonly Ticket[] },
    private readonly decisions: Decisions,
  ) {
    super();
  }

  ofPurchase(purchaseId: string, legalEntityId: string): Promise<PurchaseTickets> {
    const refunded = new Set(
      this.decisions.rows.flatMap(({ lines }) => lines.map(({ ticketId }) => ticketId)),
    );
    const tickets = this.tickets.rows.filter((ticket) => {
      const row = ticket.snapshot();
      return row.purchaseId === purchaseId && row.legalEntityId === legalEntityId;
    });
    return Promise.resolve({ tickets, refunded });
  }
}

/** `payment`, en mémoire : les demandes reçues ; `refusal` posé, il refuse la suivante. */
export class RecordingCardRefunds extends CardRefunds {
  readonly amounts: AmountRefundRequest[] = [];
  readonly remainders: { target: CardRefundTarget; request: RemainderRefundRequest }[] = [];
  refusal: Error | null = null;

  requestRemainder(
    target: CardRefundTarget,
    request: RemainderRefundRequest,
  ): Promise<readonly RequestedCardRefund[]> {
    this.remainders.push({ target, request });
    return Promise.resolve([requested(`rq-r${String(this.remainders.length)}`, 0)]);
  }

  requestAmount(request: AmountRefundRequest): Promise<RequestedCardRefund> {
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    this.amounts.push(request);
    return Promise.resolve(requested(`rq-a${String(this.amounts.length)}`, request.amountCents));
  }

  retry(): Promise<void> {
    return Promise.resolve();
  }
}

function requested(requestId: string, announcedCents: number): RequestedCardRefund {
  return { requestId, paymentId: "pay", form: "amount", announcedCents, state: "to_issue" };
}

/** « Remboursée en entier ? », lu dans les décisions du double, comme en base. */
export class WholeFromDecisions extends WholePurchaseRefunds {
  constructor(private readonly decisions: Decisions) {
    super();
  }

  isWholePurchaseRefunded(purchaseId: string): Promise<boolean> {
    return Promise.resolve(
      this.decisions.rows.some(
        (row) => row.purchaseId === purchaseId && row.scope === "whole_purchase",
      ),
    );
  }
}

/** Les avoirs demandés, dans l'ordre ; un refus que la scène lui fait lever. */
export class RecordingCreditNotes extends RefundCreditNotes {
  readonly credited: CreditedDecision[] = [];
  refusal: Error | null = null;
  creditDecision(decision: CreditedDecision): Promise<void> {
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    this.credited.push(decision);
    return Promise.resolve();
  }
}
