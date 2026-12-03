import type { INestApplication } from "@nestjs/common";

import type { Invoice } from "../src/lafoliecoffee/accounting/domain/entities/invoice.js";
import { CreditNoteIssuedFact } from "../src/lafoliecoffee/accounting/domain/events/credit-note-issued.fact.js";
import { InvoiceIssuedFact } from "../src/lafoliecoffee/accounting/domain/events/invoice-issued.fact.js";
import {
  CreditNoteIssuedEvent,
  InvoiceIssuedEvent,
} from "../src/lafoliecoffee/accounting/domain/events/invoice.events.js";
import {
  InvoiceOrderIdsReader,
  InvoiceOrderLinks,
} from "../src/lafoliecoffee/accounting/domain/ports/invoice-order-links.js";
import type { CitedOrder } from "../src/lafoliecoffee/accounting/domain/services/guarded-order-references.js";
import { InvoiceNumbering } from "../src/lafoliecoffee/accounting/domain/ports/invoice-numbering.js";
import { InvoiceRepository } from "../src/lafoliecoffee/accounting/domain/ports/invoice.repository.js";
import type { InvoiceNumber } from "../src/lafoliecoffee/accounting/domain/value-objects/invoice-number.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../src/platform/events/domain-event-publisher.js";
import { DurablePublisher } from "../src/platform/outbox/durable-publisher.js";
import { Clock } from "../src/platform/time/clock.js";

/**
 * **Une pièce construite à la main par le domaine, puis numérotée et écrite
 * par les vrais adaptateurs** — pour les suites qui éprouvent la base, la
 * lecture ou le rendu d'une pièce que la demande ne sait pas fabriquer : une
 * facture d'un vendeur de fixture, un avoir aux lignes choisies, un préfixe
 * faux que seul le déclencheur refuse. Le numéro, l'écriture et les faits
 * sont ceux de l'émission ; seul le jugement de la demande est sauté. Les
 * commandes des pièces citées, s'il y en a, sont rangées dans
 * `invoice_order` au même rang, comme la porte des demandes le fait.
 */
export async function issueHandBuilt(
  app: INestApplication,
  legalEntityId: string,
  issuedOn: string,
  build: (number: InvoiceNumber) => Invoice,
  orderIds: readonly string[] = [],
): Promise<Invoice> {
  const at = app.get(Clock).now();
  return app.get(UnitOfWork).run(async () => {
    const number = await app.get(InvoiceNumbering).next(legalEntityId, issuedOn);
    const invoice = build(number);
    await app.get(InvoiceRepository).insert(invoice);
    if (orderIds.length > 0) {
      await app.get(InvoiceOrderLinks).link(invoice, citedOf(invoice, orderIds));
    }
    const events = app.get(DomainEventPublisher);
    const durable = app.get(DurablePublisher);
    if (invoice.isCreditNote) {
      await events.publishTraced(new CreditNoteIssuedEvent(invoice, at));
      await durable.publish(new CreditNoteIssuedFact(invoice.id).durableFact());
    } else {
      await events.publishTraced(new InvoiceIssuedEvent(invoice, at));
      await durable.publish(new InvoiceIssuedFact(invoice.id).durableFact());
    }
    return invoice;
  });
}

/** Les pièces citées de la pièce, chacune avec la commande de son rang. */
function citedOf(invoice: Invoice, orderIds: readonly string[]): CitedOrder[] {
  return invoice.toState().orders.flatMap((reference, rank) => {
    const orderId = orderIds[rank];
    return orderId === undefined ? [] : [{ ...reference, orderId }];
  });
}

/** Les commandes d'une pièce déjà émise, par rang — pour que son avoir les cite. */
export async function orderIdsOf(
  app: INestApplication,
  invoiceId: string,
): Promise<readonly string[]> {
  return (await app.get(InvoiceOrderIdsReader).orderIdsOf([invoiceId])).get(invoiceId) ?? [];
}
