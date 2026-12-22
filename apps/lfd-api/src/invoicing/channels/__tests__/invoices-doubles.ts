import type { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import type { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import type { DurablePublisher } from "../../../platform/outbox/durable-publisher.js";
import type { Clock } from "../../../platform/time/clock.js";
import { InvoiceIssuer } from "../../invoice/application/invoice-issuer.js";
import { StandaloneCreditNoteIssuer } from "../../invoice/application/standalone-credit-note-issuer.js";
import {
  CreditableInvoiceReader,
  type CreditableInvoice,
} from "../../invoice/domain/ports/creditable-invoice.reader.js";
import type { StandaloneCreditNotes } from "../requests/standalone-credit-notes.js";
import type { Invoice, IssueInvoiceInput } from "../../invoice/domain/entities/invoice.js";
import type { InvoiceRequest } from "../../invoice/domain/entities/invoice-request.js";
import { SELLER, SELLER_FACTS } from "../../invoice/domain/entities/__tests__/invoice-fixtures.js";
import { InvoiceIssuedBeforePreviousError } from "../../invoice/domain/errors/invoice-errors.js";
import { InvoiceSellerSource } from "../../invoice/domain/ports/invoice-seller-source.js";
import { InvoiceRepository } from "../../invoice/domain/ports/invoice.repository.js";
import { InvoiceLock } from "../../invoice/domain/ports/invoice-lock.js";
import type { ComposedInvoiceSeller } from "../../invoice/domain/services/invoice-seller-composition.js";
import { InvoiceNumbering } from "../../numbering/domain/ports/invoice-numbering.js";
import { InvoiceNumber } from "../../numbering/domain/value-objects/invoice-number.js";
import type { Invoices } from "../requests/invoices.js";
import type { IssuanceReadiness } from "../readings/issuance-readiness.js";
import { SellerIssuanceReadiness } from "../../invoice/application/seller-issuance-readiness.js";

/**
 * **Les doublés du canal des demandes** : l'émission réelle du bloc, sur une
 * mémoire des pièces et un compteur en mémoire. Une suite de l'application
 * éprouve ainsi ses demandes contre les vrais refus et la vraie ventilation,
 * sans atteindre l'intérieur du bloc.
 */

/** Les pièces écrites, dans l'ordre d'émission. */
export class MemoryInvoices extends InvoiceRepository {
  readonly inserted: Invoice[] = [];
  insert(invoice: Invoice): Promise<void> {
    this.inserted.push(invoice);
    return Promise.resolve();
  }
  attachDocument(): Promise<void> {
    return Promise.resolve();
  }
}

/** La facture et ses avoirs, relus dans les pièces écrites en mémoire. */
export class MemoryCreditableInvoices extends CreditableInvoiceReader {
  constructor(private readonly pieces: MemoryInvoices) {
    super();
  }
  withCreditNotes(invoiceId: string): Promise<CreditableInvoice | null> {
    const invoice = this.pieces.inserted.find((piece) => piece.id === invoiceId);
    if (invoice === undefined) {
      return Promise.resolve(null);
    }
    const creditNotes = this.pieces.inserted.filter(
      (piece) => piece.toState().correctedInvoiceId === invoiceId,
    );
    return Promise.resolve({ invoice, creditNotes });
  }
}

/** Un rang de plus à chaque pièce, préfixe `LFD`. */
export class CountingNumbering extends InvoiceNumbering {
  private rank = 0;
  next(_legalEntityId: string, issuedOn: string): Promise<InvoiceNumber> {
    this.rank += 1;
    return Promise.resolve(InvoiceNumber.compose("LFD", Number(issuedOn.slice(0, 4)), this.rank));
  }
}

/** Le compteur, avec la règle que la base tient : jamais un jour antérieur au dernier émis. */
export class ChronologicalNumbering extends InvoiceNumbering {
  private rank = 0;
  private lastIssuedOn = "";
  readonly taken: string[] = [];
  next(legalEntityId: string, issuedOn: string): Promise<InvoiceNumber> {
    if (issuedOn < this.lastIssuedOn) {
      return Promise.reject(new InvoiceIssuedBeforePreviousError(legalEntityId, issuedOn));
    }
    this.rank += 1;
    this.lastIssuedOn = issuedOn;
    const number = InvoiceNumber.compose("LFD", Number(issuedOn.slice(0, 4)), this.rank);
    this.taken.push(number.value);
    return Promise.resolve(number);
  }
}

/** Le vendeur des specs : l'entité des fixtures, ou un autre qu'on lui donne. */
export class FixedSellerSource extends InvoiceSellerSource {
  constructor(
    private readonly composed: ComposedInvoiceSeller | null = {
      facts: SELLER_FACTS,
      seller: SELLER,
    },
  ) {
    super();
  }

  sellerOf(): Promise<ComposedInvoiceSeller | null> {
    return Promise.resolve(this.composed);
  }
}

/** Des identifiants au format ULID, dans l'ordre : `…000001`, `…000002`… */
export class SequentialIds extends IdGenerator {
  private counter = 0;
  next(): string {
    this.counter += 1;
    return `01JBQ7Z5K8M3QT9P2X4B${String(this.counter).padStart(6, "0")}`;
  }
}

/** La demande d'une entrée d'émission de spec : sans numéro ni vendeur. */
export function requestOf(input: IssueInvoiceInput): InvoiceRequest {
  const { number: _number, sellerFacts: _facts, seller, ...rest } = input;
  return { ...rest, legalEntityId: seller.legalEntityId };
}

/** Ce que l'émission des specs reçoit. */
export interface MemoryIssuancePorts {
  readonly numbering: InvoiceNumbering;
  readonly invoices: InvoiceRepository;
  readonly clock: Clock;
  readonly events: DomainEventPublisher;
  readonly uow: UnitOfWork;
  readonly durable: DurablePublisher;
  readonly ids: IdGenerator;
  readonly sellers?: InvoiceSellerSource;
}

/** Le canal des demandes des specs : l'émission réelle, sur des doubles. */
export function memoryInvoices(ports: MemoryIssuancePorts): Invoices {
  const { numbering, invoices, clock, events, uow, durable, ids } = ports;
  return new InvoiceIssuer(
    numbering,
    invoices,
    ports.sellers ?? new FixedSellerSource(),
    clock,
    events,
    uow,
    durable,
    ids,
  );
}

/**
 * L'avoir d'une facture sans bon des specs : l'émission réelle, relisant les
 * pièces de `invoices` quand c'est une mémoire.
 */
export function memoryStandaloneCreditNotes(
  ports: Omit<MemoryIssuancePorts, "ids" | "sellers">,
): StandaloneCreditNotes {
  const pieces = ports.invoices instanceof MemoryInvoices ? ports.invoices : new MemoryInvoices();
  return new StandaloneCreditNoteIssuer(
    new MemoryCreditableInvoices(pieces),
    ports.numbering,
    ports.invoices,
    ports.clock,
    ports.events,
    ports.uow,
    ports.durable,
    new RecordingInvoiceLock(),
  );
}

/** Les manques des parties, jugés sur le vendeur des specs (celui des fixtures par défaut). */
export function memoryReadiness(
  sellers: InvoiceSellerSource = new FixedSellerSource(),
): IssuanceReadiness {
  return new SellerIssuanceReadiness(sellers);
}

/**
 * Le verrou d'une facture, en mémoire : il note les factures verrouillées,
 * dans l'ordre, dans un journal que l'appelant peut partager avec d'autres
 * doublés pour éprouver l'ordre des gestes.
 */
export class RecordingInvoiceLock extends InvoiceLock {
  constructor(
    readonly log: string[] = [],
    private readonly known: (invoiceId: string) => boolean = () => true,
  ) {
    super();
  }
  lock(invoiceId: string): Promise<boolean> {
    this.log.push(`lock:${invoiceId}`);
    return Promise.resolve(this.known(invoiceId));
  }
}
