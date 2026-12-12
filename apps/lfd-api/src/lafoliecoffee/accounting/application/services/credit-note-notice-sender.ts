import { Injectable } from "@nestjs/common";

import type { Invoice } from "../../../../invoicing/channels/body/index.js";
import type { InvoiceDocument } from "../../../../invoicing/channels/documents/index.js";
import { Mail } from "../../../../mail/channels/requests/mail.js";
import { DEFAULT_MAIL_LOCALE } from "../../../../mail/channels/templates/mail-locale.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceNoticeEvent } from "../../domain/events/invoice-notice.events.js";
import { InvoiceMailOrigins } from "../../domain/ports/invoice-mail-origins.js";
import { creditNoteNoticeContent } from "../../domain/services/credit-note-notice-wording.js";
import type { InvoiceRecipient } from "../../domain/services/invoice-notice-recipients.js";
import { InvoiceNoticeAddressees } from "./invoice-notice-addressees.js";
import {
  CREDIT_NOTE_NOTICE_TEMPLATE,
  INVOICES_PATH,
  invoiceMailSubjects,
  isCompanyBuyer,
  storedNoticeDocument,
} from "./invoice-notice-mail.js";

/**
 * **« Votre avoir AV-… » est demandé** — l'avoir d'une facture libre
 * (`plan-facture-libre.md`, § 2.12 nonies), aux destinataires de sa facture
 * (`InvoiceNoticeAddressees` : l'avoir recopie l'acheteur et sa sorte).
 *
 * Il n'est appelé que pour un avoir RETENU : la retenue est ce qui distingue
 * l'avoir d'une facture libre de celui d'une facture de bons, qui n'envoie
 * rien. Comme la facture : les demandes et le fait `invoice.notice_sent`
 * (sujet : l'avoir) dans une transaction, la pièce PAR RÉFÉRENCE, la clé
 * d'idempotence sur l'avoir et l'identifiant stable du destinataire.
 *
 * Personne à qui l'envoyer : rien n'est demandé ni journalisé, `onRequested`
 * n'est pas appelé — la retenue reste, et le détail le dit.
 */
@Injectable()
export class CreditNoteNoticeSender {
  constructor(
    private readonly addressees: InvoiceNoticeAddressees,
    private readonly origins: InvoiceMailOrigins,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly mail: Mail,
  ) {}

  /** @returns les destinataires ; vide : personne, rien n'est parti. */
  async send(
    note: Invoice,
    document: InvoiceDocument | null,
    onRequested: () => Promise<void>,
  ): Promise<readonly InvoiceRecipient[]> {
    const accountless = !isCompanyBuyer(note);
    const client = accountless ? null : this.origins.clientBaseUrl();
    const content = creditNoteNoticeContent(
      note.toState(),
      client === null ? "" : `${client}${INVOICES_PATH}`,
      accountless,
    );
    const recipients = content === null ? [] : await this.addressees.of(note, []);
    if (content === null || recipients.length === 0) {
      return [];
    }
    const data = {
      ...content,
      locale: DEFAULT_MAIL_LOCALE,
      document: storedNoticeDocument(note, document),
    };
    await this.uow.run(async () => {
      for (const recipient of recipients) {
        await this.mail.send({
          template: CREDIT_NOTE_NOTICE_TEMPLATE,
          to: recipient.email,
          data,
          subjects: invoiceMailSubjects(note, []),
          idempotencyKey: `credit_note.notice:${note.id}:${recipient.id}`,
        });
      }
      await this.events.publishTraced(
        new InvoiceNoticeEvent(note, recipients.length, null, this.clock.now()),
      );
      await onRequested();
    });
    return recipients;
  }
}
