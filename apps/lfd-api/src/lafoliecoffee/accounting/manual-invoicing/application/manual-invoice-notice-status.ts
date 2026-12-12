import type { ManualInvoiceNoticeView } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import type { Invoice } from "../../../../invoicing/channels/body/index.js";
import { MailSubjectDeliveries } from "../../../../mail/channels/deliveries/mail-subject-deliveries.js";
import { InvoiceNoticeAddressees } from "../../application/services/invoice-notice-addressees.js";
import { INVOICE_NOTICE_TEMPLATE } from "../../application/services/invoice-notice-sender.js";
import { InvoiceNoticeHoldReader } from "../../domain/ports/invoice-notice-holds.js";
import { manualInvoiceNoticeState } from "../domain/services/manual-invoice-notice-state.js";

/**
 * **L'état de l'e-mail « Votre facture » d'une facture libre**
 * (`plan-facture-libre.md`, § 2.12 nonies), pour son détail : parti (le
 * suivi des e-mails en garde la première demande), retenu, personne à qui
 * l'envoyer, ou en cours. Les adresses sont celles que l'envoi viserait
 * aujourd'hui, par la même règle que lui (`InvoiceNoticeAddressees`) : le
 * suivi ne rend jamais une adresse.
 */
@Injectable()
export class ManualInvoiceNoticeStatus {
  constructor(
    private readonly addressees: InvoiceNoticeAddressees,
    private readonly mails: MailSubjectDeliveries,
    private readonly holds: InvoiceNoticeHoldReader,
  ) {}

  async of(invoice: Invoice): Promise<ManualInvoiceNoticeView> {
    const [recipients, mails, held] = await Promise.all([
      this.addressees.of(invoice, []),
      this.mails.forSubjects("invoice", [invoice.id]),
      this.holds.isUnsent(invoice.id),
    ]);
    const requestedAt = (mails.get(invoice.id) ?? [])
      .filter((mail) => mail.template === INVOICE_NOTICE_TEMPLATE)
      .map((mail) => mail.requestedAt.getTime());
    const firstRequestedAt = requestedAt.length === 0 ? null : new Date(Math.min(...requestedAt));
    return {
      state: manualInvoiceNoticeState({
        firstRequestedAt,
        held,
        recipientCount: recipients.length,
      }),
      sentAt: firstRequestedAt?.toISOString() ?? null,
      recipients: recipients.map((recipient) => recipient.email),
    };
  }
}
