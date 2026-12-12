import type { ManualInvoiceNoticeView } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { MailSubjectDeliveries } from "../../../../mail/channels/deliveries/mail-subject-deliveries.js";
import type { ManualQuoteState } from "../domain/entities/manual-quote.js";
import { ManualQuoteAddressees } from "./manual-quote-addressees.js";
import { QUOTE_NOTICE_TEMPLATE } from "./manual-quote-notice-sender.js";

/**
 * **L'état de l'e-mail « Votre devis »** (`plan-facture-libre.md`, § 2.12
 * decies), pour le détail : parti (le suivi des e-mails en garde la première
 * demande), personne à qui l'envoyer, en cours (demandé, pas encore au
 * suivi), ou retenu (envoi manuel, « Envoyer le devis »). `null` pour un
 * brouillon : rien n'est à envoyer.
 */
@Injectable()
export class ManualQuoteNoticeStatus {
  constructor(
    private readonly addressees: ManualQuoteAddressees,
    private readonly mails: MailSubjectDeliveries,
  ) {}

  async of(quote: ManualQuoteState): Promise<ManualInvoiceNoticeView | null> {
    if (quote.state === "draft") {
      return null;
    }
    const [recipients, mails] = await Promise.all([
      this.addressees.of(quote),
      this.mails.forSubjects("manual_quote", [quote.id]),
    ]);
    const requestedAt = (mails.get(quote.id) ?? [])
      .filter((mail) => mail.template === QUOTE_NOTICE_TEMPLATE)
      .map((mail) => mail.requestedAt.getTime());
    const first = requestedAt.length === 0 ? null : new Date(Math.min(...requestedAt));
    const state =
      first !== null
        ? "sent"
        : recipients.length === 0
          ? "no_recipient"
          : quote.noticeRequestedAt !== null
            ? "pending"
            : "held";
    return {
      state,
      sentAt: first?.toISOString() ?? null,
      recipients: recipients.map((recipient) => recipient.email),
    };
  }
}
