import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import {
  linkedOrderIds,
  MemoryInvoiceOrderIds,
  memoryRequests,
} from "../../services/__tests__/invoice-issuer-doubles.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { Invoice } from "../../../../../invoicing/channels/body/index.js";
import { SELLER_FACTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  CardInvoiceOutcomes,
  type CardInvoiceOutcomeKey,
} from "../../../domain/ports/card-invoice-outcomes.js";
import { CardInvoicingReader } from "../../../domain/ports/card-invoicing.reader.js";
import { ChronologicalNumbering } from "../../../../../invoicing/channels/__tests__/invoices-doubles.js";
import { OrderInvoicesReader } from "../../../domain/ports/order-invoices.reader.js";
import { OrderInvoicingLock } from "../../../domain/ports/order-invoicing-lock.js";
import {
  RefundCreditLinks,
  RefundsToCreditReader,
  type CreditableRefund,
  type CreditableRefundNature,
} from "../../../domain/ports/refunds-to-credit.js";
import type { CardInvoiceCandidate } from "../../../domain/services/card-invoicing.js";
import type { InvoiceSellerFacts } from "../../../domain/services/invoice-issuance-blockers.js";
import { CREDITOR } from "../../../domain/services/__tests__/collection-fixtures.js";
import { CardGroupingResolver } from "../../services/card-grouping-resolver.js";
import { RefundReconciler } from "../../services/refund-reconciler.js";
import { IssueCardInvoiceHandler } from "../issue-card-invoice.handler.js";
import { ReconcileRefundsHandler } from "../reconcile-refunds.handler.js";
import { FixedBuyers, FixedCreditors, UlidSequence } from "./collection-doubles.js";
import { FixedIssuers, MemoryInvoices } from "./monthly-invoice-doubles.js";
import { RecordingDurable } from "./notice-doubles.js";
import {
  ModeDatesStore,
  PayerModesStore,
  StoreModeDatesReader,
  StorePayerModesReader,
} from "./billing-mode-doubles.js";
import { CardGroupedOutcomeStore, StoreCardGroupedOutcomeReader } from "./card-grouped-doubles.js";
import {
  PayerCardInvoicingStore,
  StorePayerCardInvoicingReader,
} from "./card-invoicing-doubles.js";

/**
 * Doublés de la facture carte et du rapprochement (lots E5a, E5b), chacun
 * héritant de son port. Ils partagent la mémoire des pièces : une facture
 * émise est vue par le lecteur suivant, comme en base.
 */

export { ChronologicalNumbering };

export class FakeCardReader extends CardInvoicingReader {
  readonly orders = new Map<string, CardInvoiceCandidate>();
  constructor(
    private readonly invoices: MemoryInvoices,
    private readonly refunds: MemoryRefunds,
  ) {
    super();
  }
  candidate(orderId: string): Promise<CardInvoiceCandidate | null> {
    const order = this.orders.get(orderId);
    if (order === undefined) {
      return Promise.resolve(null);
    }
    const invoiced = this.invoices.inserted.some(
      (invoice) => !invoice.isCreditNote && linkedOrderIds(invoice).includes(orderId),
    );
    const refundedCents = this.refunds.rows
      .filter((row) => row.orderId === orderId)
      .reduce((sum, row) => sum + row.amountCents, 0);
    return Promise.resolve({ ...order, invoiced, refundedCents });
  }
}

export class RecordingLock extends OrderInvoicingLock {
  readonly locked: string[] = [];
  lock(orderId: string): Promise<void> {
    this.locked.push(orderId);
    return Promise.resolve();
  }
}

export interface CardOutcomeRow {
  readonly key: CardInvoiceOutcomeKey;
  readonly invoiceId: string | null;
  readonly message: string | null;
}

export class MemoryCardOutcomes extends CardInvoiceOutcomes {
  readonly rows = new Map<string, CardOutcomeRow>();
  recordIssued(key: CardInvoiceOutcomeKey, invoiceId: string): Promise<void> {
    this.rows.set(key.orderId, { key, invoiceId, message: null });
    return Promise.resolve();
  }
  recordBlocked(key: CardInvoiceOutcomeKey, message: string): Promise<boolean> {
    const known = this.rows.get(key.orderId);
    if (known !== undefined && known.invoiceId === null && known.message === message) {
      return Promise.resolve(false);
    }
    this.rows.set(key.orderId, { key, invoiceId: null, message });
    return Promise.resolve(true);
  }
}

export class MemoryOrderInvoices extends OrderInvoicesReader {
  constructor(private readonly invoices: MemoryInvoices) {
    super();
  }
  ofOrder(orderId: string): Promise<readonly Invoice[]> {
    return Promise.resolve(
      this.invoices.inserted.filter((invoice) => linkedOrderIds(invoice).includes(orderId)),
    );
  }
}

interface RefundRow extends CreditableRefund {
  readonly orderId: string;
}

/**
 * Les remboursements réussis, et leur rapprochement — les deux ports. Comme
 * `public.refund_credit` : un rapprochement par remboursement, jamais deux.
 */
export class MemoryRefunds extends RefundsToCreditReader {
  rows: RefundRow[] = [];
  readonly links = new MemoryRefundLinks(this);
  add(
    orderId: string,
    refundId: string,
    amountCents: number,
    nature: CreditableRefundNature | null = "return",
  ): void {
    this.rows.push({
      orderId,
      refundId,
      amountCents,
      nature,
      creditNoteId: null,
      reconciled: false,
    });
  }
  succeededOf(orderId: string): Promise<readonly CreditableRefund[]> {
    return Promise.resolve(this.rows.filter((row) => row.orderId === orderId));
  }
}

export class MemoryRefundLinks extends RefundCreditLinks {
  constructor(private readonly refunds: MemoryRefunds) {
    super();
  }
  link(refundId: string, creditNoteId: string): Promise<void> {
    return this.reconcile(refundId, creditNoteId);
  }
  noteAdjustment(refundId: string): Promise<void> {
    return this.reconcile(refundId, null);
  }
  private reconcile(refundId: string, creditNoteId: string | null): Promise<void> {
    const known = this.refunds.rows.find((row) => row.refundId === refundId);
    if (known === undefined || known.reconciled) {
      return Promise.reject(new Error(`rapprochement refusé : ${refundId}`));
    }
    this.refunds.rows = this.refunds.rows.map((row) =>
      row.refundId === refundId ? { ...row, creditNoteId, reconciled: true } : row,
    );
    return Promise.resolve();
  }
}

/** Tout le monde câblé sur la même mémoire et la même horloge, avançable. */
export function cardWorld(at: Date, issuers: readonly InvoiceSellerFacts[] = [SELLER_FACTS]) {
  const invoices = new MemoryInvoices();
  const refunds = new MemoryRefunds();
  const reader = new FakeCardReader(invoices, refunds);
  const outcomes = new MemoryCardOutcomes();
  const numbering = new ChronologicalNumbering();
  const journal = new RecordingJournal();
  const events = new RecordingPublisher();
  const durable = new RecordingDurable();
  const lock = new RecordingLock();
  const clock = new FixedClock(at);
  const uow = new DirectUnitOfWork();
  const ids = new UlidSequence();
  const requests = memoryRequests({
    numbering: numbering,
    invoices: invoices,
    clock: clock,
    events: events,
    uow: uow,
    durable: durable,
  });
  const reconciler = new RefundReconciler(
    new MemoryOrderInvoices(invoices),
    refunds,
    refunds.links,
    requests,
    new MemoryInvoiceOrderIds(),
    journal,
    events,
    clock,
    reader,
  );
  const cardInvoicing = new PayerCardInvoicingStore();
  const groupedOutcomes = new CardGroupedOutcomeStore();
  const grouping = new CardGroupingResolver(
    new FixedIssuers(issuers),
    new StorePayerCardInvoicingReader(cardInvoicing),
    new StoreModeDatesReader(new ModeDatesStore()),
    new StorePayerModesReader(new PayerModesStore()),
    new StoreCardGroupedOutcomeReader(groupedOutcomes),
  );
  const handler = new IssueCardInvoiceHandler(
    lock,
    reader,
    new FixedCreditors(CREDITOR),
    new FixedIssuers(issuers),
    new FixedBuyers(),
    requests,
    outcomes,
    reconciler,
    grouping,
    journal,
    ids,
    clock,
    uow,
  );
  const reconcile = new ReconcileRefundsHandler(lock, reconciler, uow);
  return {
    invoices,
    refunds,
    reader,
    outcomes,
    numbering,
    journal,
    events,
    durable,
    lock,
    handler,
    reconcile,
    clock,
    cardInvoicing,
    groupedOutcomes,
  };
}
