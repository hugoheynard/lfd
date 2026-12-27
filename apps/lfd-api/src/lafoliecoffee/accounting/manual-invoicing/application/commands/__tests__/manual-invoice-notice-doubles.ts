import { MemoryInvoiceById } from "../../../../../../invoicing/channels/__tests__/invoice-reader-doubles.js";
import {
  OpenableUnitOfWork,
  RecordingMail,
} from "../../../../../../mail/channels/requests/__tests__/recording-mail.js";
import { InMemoryGestureIntentLedger } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../../platform/intent/once-per-intent.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { RecordingDurable } from "../../../../application/commands/__tests__/notice-doubles.js";
import { MemoryInvoiceOrderIds } from "../../../../application/services/__tests__/invoice-issuer-doubles.js";
import {
  FixedInvoicePeriods,
  FixedPayerContacts,
  FixedSeparateOrders,
} from "../../../../application/services/__tests__/issued-invoice-doubles.js";
import { FixedOneOffBuyers } from "../../../../application/services/__tests__/one-off-buyer-doubles.js";
import { CreditNoteNoticeSender } from "../../../../application/services/credit-note-notice-sender.js";
import { InvoiceNoticeAddressees } from "../../../../application/services/invoice-notice-addressees.js";
import { InvoiceNoticeSender } from "../../../../application/services/invoice-notice-sender.js";
import { InvoiceMailOrigins } from "../../../../domain/ports/invoice-mail-origins.js";
import { InvoiceSiteContactsReader } from "../../../../domain/ports/invoice-site-contacts.reader.js";
import type {
  NoticeAddress,
  PayerNoticeContacts,
} from "../../../../domain/services/collection-notice-recipient.js";
import { SendManualInvoiceNoticeHandler } from "../send-manual-invoice-notice.handler.js";
import { NOW, RecordedActivities, manualWorld } from "./manual-invoice-doubles.js";
import { RecordingInvoicePayLinks } from "../../../../application/services/__tests__/invoice-pay-link-doubles.js";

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

/**
 * Une facture libre émise par le vrai handler, puis son e-mail : les
 * adresses, l'envoi réel de « Votre facture » et « Envoyer la facture », sur
 * les mêmes mémoires (pièces, ponctuels, retenues).
 */
export function manualNoticeWorld(contacts: ReadonlyMap<string, PayerNoticeContacts> = new Map()) {
  const world = manualWorld();
  const clock = new FixedClock(NOW);
  const invoices = new MemoryInvoiceById(world.invoices.inserted);
  const addressees = new InvoiceNoticeAddressees(
    new FixedPayerContacts(contacts),
    new NoSites(),
    new FixedOneOffBuyers(world.oneOffs.created),
  );
  const uow = new OpenableUnitOfWork();
  const mails = new RecordingMail(uow);
  const journal = new RecordingPublisher();
  const sender = new InvoiceNoticeSender(
    invoices,
    new FixedInvoicePeriods(new Map()),
    addressees,
    new CreditNoteNoticeSender(addressees, new Origins(), clock, journal, uow, mails),
    new MemoryInvoiceOrderIds(),
    new Origins(),
    clock,
    journal,
    uow,
    mails,
    new RecordingInvoicePayLinks(),
    new FixedSeparateOrders(),
  );
  const durable = new RecordingDurable();
  const send = new SendManualInvoiceNoticeHandler(
    new RecordedActivities(world.recorder),
    invoices,
    addressees,
    world.holds,
    durable,
    new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
    clock,
    uow,
  );
  return { ...world, addressees, sender, mails, journal, durable, send };
}
