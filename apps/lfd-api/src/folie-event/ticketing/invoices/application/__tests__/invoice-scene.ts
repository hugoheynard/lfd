import {
  CountingNumbering,
  memoryInvoices,
  MemoryInvoices,
  memoryStandaloneCreditNotes,
  SequentialIds,
} from "../../../../../invoicing/channels/__tests__/invoices-doubles.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { RecordingDurableFacts } from "../../../purchase/application/__tests__/purchase-doubles.js";
import { refundScene } from "../../../refunds/application/__tests__/refund-scene.js";
import { PurchaseTicketsFromRows } from "../../../refunds/application/__tests__/refund-doubles.js";
import { refundReasonOf } from "../../domain/credit-note-reasons.js";
import {
  PurchaseInvoiceLedger,
  type IssuedPurchaseCreditNote,
  type IssuedPurchaseInvoice,
  type RefusedPurchaseInvoice,
} from "../../domain/ports/purchase-invoice-ledger.js";
import {
  PurchaseInvoiceReader,
  type UncreditedRefund,
} from "../../domain/ports/purchase-invoice.reader.js";
import { EventInvoiceRequests } from "../event-invoice-requests.js";
import { PurchaseCreditNotes } from "../purchase-credit-notes.js";
import { PurchaseInvoicing } from "../purchase-invoicing.js";

/** Les registres de la billetterie, en mémoire, comme les trois tables. */
export class InvoiceBooks {
  readonly invoices: IssuedPurchaseInvoice[] = [];
  readonly refusals = new Map<string, RefusedPurchaseInvoice & { readonly attempts: number }>();
  readonly creditNotes: IssuedPurchaseCreditNote[] = [];
}

export class MemoryLedger extends PurchaseInvoiceLedger {
  constructor(private readonly books: InvoiceBooks) {
    super();
  }
  recordIssued(issued: IssuedPurchaseInvoice): Promise<void> {
    if (this.books.invoices.some(({ purchaseId }) => purchaseId === issued.purchaseId)) {
      return Promise.reject(new RangeError("purchase_invoice_pkey"));
    }
    this.books.invoices.push(issued);
    this.books.refusals.delete(issued.purchaseId);
    return Promise.resolve();
  }
  recordRefused(refused: RefusedPurchaseInvoice): Promise<void> {
    const attempts = (this.books.refusals.get(refused.purchaseId)?.attempts ?? 0) + 1;
    this.books.refusals.set(refused.purchaseId, { ...refused, attempts });
    return Promise.resolve();
  }
  recordCreditNote(issued: IssuedPurchaseCreditNote): Promise<void> {
    this.books.creditNotes.push(issued);
    return Promise.resolve();
  }
}

/** La facture d'une commande, et ses décisions sans avoir, lues dans les registres et les décisions. */
export class MemoryInvoiceReader extends PurchaseInvoiceReader {
  constructor(
    private readonly books: InvoiceBooks,
    private readonly decisions: {
      readonly rows: readonly {
        readonly id: string;
        readonly purchaseId: string;
        readonly reason: string;
        readonly lines: readonly { readonly amountCents: number }[];
      }[];
    },
  ) {
    super();
  }
  invoiceOf(purchaseId: string): Promise<string | null> {
    return Promise.resolve(
      this.books.invoices.find((row) => row.purchaseId === purchaseId)?.invoiceId ?? null,
    );
  }
  uncreditedRefunds(purchaseId: string): Promise<readonly UncreditedRefund[]> {
    const credited = new Set(this.books.creditNotes.map((note) => note.refundDecisionId));
    return Promise.resolve(
      this.decisions.rows
        .filter((row) => row.purchaseId === purchaseId && !credited.has(row.id))
        .map((row) => ({
          decisionId: row.id,
          reason: refundReasonOf(row.reason) ?? "team_gesture",
          amountCents: row.lines.reduce((sum, line) => sum + line.amountCents, 0),
        }))
        .filter(({ amountCents }) => amountCents > 0),
    );
  }
}

/**
 * Une commande payée de `count` billets à 15 €, la vraie émission du bloc
 * `invoicing` sur ses doublés (mémoire des pièces, compteur), et par-dessus
 * les vrais gestes de la facture de Folie Event.
 */
export async function invoiceScene(count = 2) {
  const scene = await refundScene(count);
  const books = new InvoiceBooks();
  const pieces = new MemoryInvoices();
  const ports = {
    numbering: new CountingNumbering(),
    invoices: pieces,
    clock: scene.clock,
    events: new RecordingPublisher(),
    uow: new DirectUnitOfWork(),
    durable: new RecordingDurableFacts(),
  };
  const requests = new EventInvoiceRequests(
    memoryInvoices({ ...ports, ids: new SequentialIds() }),
    memoryStandaloneCreditNotes(ports),
  );
  const reader = new MemoryInvoiceReader(books, scene.decisions);
  const ledger = new MemoryLedger(books);
  const ids = new SequentialIds();
  const creditNotes = new PurchaseCreditNotes(requests, reader, ledger, ids);
  const invoicing = new PurchaseInvoicing(
    scene.purchaseLocks,
    scene.reader,
    new PurchaseTicketsFromRows(scene.tickets, scene.decisions),
    reader,
    ledger,
    requests,
    creditNotes,
    ids,
  );
  return { ...scene, books, pieces, requests, creditNotes, invoicing };
}
