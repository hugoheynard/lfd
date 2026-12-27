import { Buffer } from "node:buffer";

import {
  OpenableUnitOfWork,
  RecordingMail,
} from "../../../../../mail/channels/requests/__tests__/recording-mail.js";
import { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { issueInput } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { InvoiceDocuments } from "../../../../../invoicing/channels/documents/invoice-documents.js";
import type { InvoiceDocument } from "../../../../../invoicing/channels/documents/index.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { InvoiceMailOrigins } from "../../../domain/ports/invoice-mail-origins.js";
import { InvoiceSiteContactsReader } from "../../../domain/ports/invoice-site-contacts.reader.js";
import type {
  NoticeAddress,
  PayerNoticeContacts,
} from "../../../domain/services/collection-notice-recipient.js";
import { CreditNoteNoticeSender } from "../credit-note-notice-sender.js";
import { InvoiceNoticeAddressees } from "../invoice-notice-addressees.js";
import { InvoiceNoticeSender } from "../invoice-notice-sender.js";
import { FixedOneOffBuyers } from "./one-off-buyer-doubles.js";
import { MemoryInvoiceNoticeHolds } from "./invoice-notice-hold-doubles.js";
import { linkOrders, MemoryInvoiceOrderIds } from "./invoice-issuer-doubles.js";
import {
  FixedInvoicePeriods,
  FixedPayerContacts,
  FixedSeparateOrders,
  MemoryInvoiceById,
  SEPTEMBER_2026,
} from "./issued-invoice-doubles.js";
import { RecordingInvoicePayLinks } from "./invoice-pay-link-doubles.js";

/** Comparé aux tampons des retenues seulement, jamais au mur. */
export const NOTICE_NOW = new Date("2026-09-30T20:05:00.000Z");

/** Le rendu doublé : il note les pièces demandées, et rend un PDF. */
export class RecordingDocuments extends InvoiceDocuments {
  readonly rendered: string[] = [];

  ensureRendered(invoiceId: string): Promise<InvoiceDocument | null> {
    this.rendered.push(invoiceId);
    return Promise.resolve({ fileName: `${invoiceId}.pdf`, bytes: Buffer.from("%PDF-1.7") });
  }
}

class NoSites extends InvoiceSiteContactsReader {
  billingContactsOf(): Promise<readonly NoticeAddress[]> {
    return Promise.resolve([]);
  }
}

class Origins extends InvoiceMailOrigins {
  clientBaseUrl(): string | null {
    return "https://boutique.test";
  }
}

const ONE_CONTACT: PayerNoticeContacts = {
  billingContacts: [{ id: "contact:1", email: "compta@port.test" }],
  owner: null,
};

/**
 * Une facture émise, l'envoi RÉEL de « Votre facture » sur des ports doublés,
 * et la table des retenues en mémoire — pour les abonnés et gestes du § 14.
 */
export function noticeWorld(
  options: {
    readonly contacts?: PayerNoticeContacts;
    /** Le numéro de la commande que la facture porte à part ; absente : l'habituelle. */
    readonly separateOrderNumber?: string;
  } = {},
) {
  const invoice = linkOrders(Invoice.issue(issueInput()), ["o_1"]);
  const uow = new OpenableUnitOfWork();
  const mails = new RecordingMail(uow);
  const events = new RecordingPublisher();
  const clock = new FixedClock(NOTICE_NOW);
  const payerId = invoice.toState().buyer.companyId;
  const invoices = new MemoryInvoiceById([invoice]);
  const sender = new InvoiceNoticeSender(
    invoices,
    new FixedInvoicePeriods(new Map([[invoice.id, SEPTEMBER_2026]])),
    new InvoiceNoticeAddressees(
      new FixedPayerContacts(new Map([[payerId, options.contacts ?? ONE_CONTACT]])),
      new NoSites(),
      new FixedOneOffBuyers(),
    ),
    new CreditNoteNoticeSender(
      new InvoiceNoticeAddressees(
        new FixedPayerContacts(new Map()),
        new NoSites(),
        new FixedOneOffBuyers(),
      ),
      new Origins(),
      clock,
      events,
      uow,
      mails,
    ),
    new MemoryInvoiceOrderIds(),
    new Origins(),
    clock,
    events,
    uow,
    mails,
    new RecordingInvoicePayLinks(),
    new FixedSeparateOrders(
      new Map(
        options.separateOrderNumber === undefined
          ? []
          : [[invoice.id, options.separateOrderNumber]],
      ),
    ),
  );
  const holds = new MemoryInvoiceNoticeHolds();
  const documents = new RecordingDocuments();
  /** Retient l'e-mail de la facture, comme l'émission interrupteur coupé. */
  async function hold(): Promise<void> {
    await holds.hold({
      invoiceId: invoice.id,
      legalEntityId: "le_1",
      periodClosesAt: SEPTEMBER_2026.closesAt,
      heldAt: NOTICE_NOW,
    });
  }
  return { invoice, invoices, uow, mails, events, clock, sender, holds, documents, hold };
}
