import {
  InvoiceCardRetentions,
  type InvoiceCardRetention,
} from "../../../../../invoicing/channels/readings/index.js";
import {
  type AmountRefundRequest,
  CardRefunds,
  CardSettlementReader,
  type CardSettlementPosition,
  type RequestedCardRefund,
  type SubjectCardRefundRequests,
  type SubjectCardRefunds,
  type SucceededCardRefund,
} from "../../../../../payment/channels/requests/index.js";

/** Ce que chaque facture garde de son paiement — ce qu'on lui donne. */
export class FixedRetentions extends InvoiceCardRetentions {
  readonly byInvoice = new Map<string, InvoiceCardRetention>();

  of(invoiceId: string): Promise<InvoiceCardRetention | null> {
    return Promise.resolve(this.byInvoice.get(invoiceId) ?? null);
  }
}

/**
 * Le reste de chaque paiement, tel que le bloc carte le rend : encaissé −
 * remboursé − demandes en cours. `FixedRefunds` le baisse à chaque demande,
 * comme une demande en vol.
 */
export class PaymentRemainders extends CardSettlementReader {
  readonly remainders = new Map<string, number>();

  remainderOf(paymentId: string): Promise<number> {
    return Promise.resolve(this.remainders.get(paymentId) ?? 0);
  }

  positionOf(): Promise<readonly CardSettlementPosition[]> {
    return Promise.reject(new Error("positionOf : hors du périmètre de ces doublés"));
  }

  succeededRefundsOf(): Promise<readonly SucceededCardRefund[]> {
    return Promise.reject(new Error("succeededRefundsOf : hors du périmètre de ces doublés"));
  }

  refundsOf(): Promise<readonly SubjectCardRefunds[]> {
    return Promise.reject(new Error("refundsOf : hors du périmètre de ces doublés"));
  }

  refundRequestsOf(): Promise<readonly SubjectCardRefundRequests[]> {
    return Promise.reject(new Error("refundRequestsOf : hors du périmètre de ces doublés"));
  }
}

/** Les demandes de montant, enregistrées ; chacune baisse le reste du paiement. */
export class RecordingAmountRefunds extends CardRefunds {
  readonly amounts: AmountRefundRequest[] = [];

  constructor(private readonly remainders: PaymentRemainders) {
    super();
  }

  requestAmount(request: AmountRefundRequest): Promise<RequestedCardRefund> {
    this.amounts.push(request);
    const left = (this.remainders.remainders.get(request.paymentId) ?? 0) - request.amountCents;
    this.remainders.remainders.set(request.paymentId, left);
    return Promise.resolve({
      requestId: `req_${String(this.amounts.length)}`,
      paymentId: request.paymentId,
      form: "amount",
      announcedCents: request.amountCents,
      state: "to_issue",
    });
  }

  requestRemainder(): Promise<readonly RequestedCardRefund[]> {
    return Promise.reject(new Error("requestRemainder : hors du périmètre de ces doublés"));
  }

  retry(): Promise<void> {
    return Promise.reject(new Error("retry : hors du périmètre de ces doublés"));
  }
}
