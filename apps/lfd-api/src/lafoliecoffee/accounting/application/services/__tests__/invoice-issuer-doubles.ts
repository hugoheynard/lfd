import { InvoiceSellerSource } from "../../../../../invoicing/invoice/domain/ports/invoice-seller-source.js";
import type { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import type { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import type { DurablePublisher } from "../../../../../platform/outbox/durable-publisher.js";
import type { Clock } from "../../../../../platform/time/clock.js";
import type { InvoiceNumbering } from "../../../../../invoicing/numbering/domain/ports/invoice-numbering.js";
import type { InvoiceRepository } from "../../../../../invoicing/invoice/domain/ports/invoice.repository.js";
import { UlidSequence } from "../../commands/__tests__/collection-doubles.js";
import { InvoiceIssuer } from "../../../../../invoicing/invoice/application/invoice-issuer.js";
import { OrderInvoiceRequests } from "../order-invoice-requests.js";
import type { InvoiceRequest } from "../../../../../invoicing/invoice/domain/entities/invoice-request.js";
import type {
  Invoice,
  IssueInvoiceInput,
} from "../../../../../invoicing/invoice/domain/entities/invoice.js";
import {
  InvoiceOrderIdsReader,
  InvoiceOrderLinks,
} from "../../../domain/ports/invoice-order-links.js";
import type { CitedOrder } from "../../../domain/services/guarded-order-references.js";
import {
  SELLER,
  SELLER_FACTS,
} from "../../../../../invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import type { ComposedInvoiceSeller } from "../../../../../invoicing/invoice/domain/services/invoice-seller-composition.js";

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

/** La demande d'une entrée d'émission de spec : sans numéro ni vendeur. */
export function requestOf(input: IssueInvoiceInput): InvoiceRequest {
  const { number: _number, sellerFacts: _facts, seller, ...rest } = input;
  return { ...rest, legalEntityId: seller.legalEntityId };
}

/** Les commandes de chaque pièce des specs, par rang — l'`invoice_order` en mémoire. */
const LINKED = new WeakMap<Invoice, readonly string[]>();
const LINKED_BY_ID = new Map<string, readonly string[]>();

/** Range les commandes d'une pièce construite à la main par une spec. */
export function linkOrders(invoice: Invoice, orderIds: readonly string[]): Invoice {
  LINKED.set(invoice, [...orderIds]);
  LINKED_BY_ID.set(invoice.id, [...orderIds]);
  return invoice;
}

/** Les commandes d'une pièce, par rang ; aucune si personne ne les a rangées. */
export function linkedOrderIds(invoice: Invoice | undefined): readonly string[] {
  return invoice === undefined ? [] : (LINKED.get(invoice) ?? []);
}

/** `invoice_order` en mémoire, écrit par la porte des demandes. */
export class MemoryInvoiceOrderLinks extends InvoiceOrderLinks {
  link(invoice: Invoice, cited: readonly CitedOrder[]): Promise<void> {
    linkOrders(
      invoice,
      cited.map((order) => order.orderId),
    );
    return Promise.resolve();
  }
}

/** Les commandes des pièces que les specs ont rangées (`linkOrders`, la porte des demandes). */
export class MemoryInvoiceOrderIds extends InvoiceOrderIdsReader {
  orderIdsOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    return Promise.resolve(
      new Map(
        invoiceIds.flatMap((id) => {
          const linked = LINKED_BY_ID.get(id);
          return linked === undefined ? [] : [[id, linked] as const];
        }),
      ),
    );
  }
}

/** Ce que l'émetteur des specs reçoit ; le vendeur, les liens et les identifiants sont ceux des doubles. */
export interface MemoryIssuancePorts {
  readonly numbering: InvoiceNumbering;
  readonly invoices: InvoiceRepository;
  readonly clock: Clock;
  readonly events: DomainEventPublisher;
  readonly uow: UnitOfWork;
  readonly durable: DurablePublisher;
}

/** La porte des demandes des specs : l'émetteur réel, sur des doubles, au vendeur des fixtures. */
export function memoryRequests(ports: MemoryIssuancePorts): OrderInvoiceRequests {
  const { numbering, invoices, clock, events, uow, durable } = ports;
  const issuer = new InvoiceIssuer(
    numbering,
    invoices,
    new FixedSellerSource(),
    clock,
    events,
    uow,
    durable,
    new UlidSequence(),
  );
  return new OrderInvoiceRequests(issuer, new MemoryInvoiceOrderLinks());
}
