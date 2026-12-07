import { Injectable, Logger } from "@nestjs/common";

import { AfterCommit } from "../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../platform/events/background-work.js";
import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceDocuments } from "../../../../invoicing/channels/documents/invoice-documents.js";
import {
  INVOICE_NOTICE_SEND_REQUESTED,
  InvoiceNoticeSendRequestedFact,
} from "../../domain/events/invoice-notice-send-requested.fact.js";
import {
  InvoiceNoticeHoldReader,
  InvoiceNoticeSentMarks,
} from "../../domain/ports/invoice-notice-holds.js";
import { InvoiceNoticeSender } from "../services/invoice-notice-sender.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const SEND_HELD_INVOICE_NOTICE = "accounting.send-held-invoice-notice";

/**
 * **« Votre facture » part au clic « Envoyer aux clients »** — l'abonné
 * durable de `invoice.notice_send_requested` (plan
 * `plan-page-procedure-de-prelevement.md`, § 14.5). Il fait ce que fait
 * `SendInvoiceNotice` — PDF, puis les demandes sous la clé d'idempotence de
 * l'envoi d'origine — et passe à l'envoi le rappel qui pose `sent_at` dans la
 * transaction des demandes : une retenue n'est « envoyée » que si ses
 * e-mails sont réellement demandés.
 *
 * La retenue se relit dans la transaction du reçu : déjà envoyée (un clic
 * rejoué, un renvoi entre-temps), rien ne part. Un redémarrage entre le reçu
 * et l'envoi laisse `sent_at` nul : la facture reste « envoi demandé, pas
 * parti » à l'écran, et le bouton la redemande.
 */
@Injectable()
@DurableHandler({ type: INVOICE_NOTICE_SEND_REQUESTED, subscriber: SEND_HELD_INVOICE_NOTICE })
export class SendHeldInvoiceNotice implements DurableSubscriber {
  private readonly logger = new Logger(SendHeldInvoiceNotice.name);

  constructor(
    private readonly documents: InvoiceDocuments,
    private readonly sender: InvoiceNoticeSender,
    private readonly holds: InvoiceNoticeHoldReader,
    private readonly marks: InvoiceNoticeSentMarks,
    private readonly clock: Clock,
    private readonly afterCommit: AfterCommit,
    private readonly work: BackgroundWork,
  ) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const { invoiceId } = InvoiceNoticeSendRequestedFact.fromPayload(delivery.payload);
    if (!(await this.holds.isUnsent(invoiceId))) {
      return;
    }
    this.afterCommit.defer(
      () => this.work.track(this.sendLogged(invoiceId), SEND_HELD_INVOICE_NOTICE),
      SEND_HELD_INVOICE_NOTICE,
    );
  }

  /** Ne lève jamais : l'issue est au journal, un incident est journalisé. */
  private async sendLogged(invoiceId: string): Promise<void> {
    try {
      const document = await this.documents.ensureRendered(invoiceId);
      await this.sender.send(invoiceId, document, () =>
        this.marks.markSent(invoiceId, this.clock.now()),
      );
    } catch (cause: unknown) {
      this.logger.error(`Facture ${invoiceId} : e-mail « votre facture » retenu non envoyé`, cause);
    }
  }
}
