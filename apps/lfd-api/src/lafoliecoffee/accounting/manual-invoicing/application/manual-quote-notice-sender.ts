import { Injectable } from "@nestjs/common";

import { Mail } from "../../../../mail/channels/requests/mail.js";
import type { MailSubject } from "../../../../mail/channels/requests/mail-subject.js";
import { DEFAULT_MAIL_LOCALE } from "../../../../mail/channels/templates/mail-locale.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { noticeAmount, noticeDay } from "../../domain/services/collection-notice-wording.js";
import type { ManualQuoteState } from "../domain/entities/manual-quote.js";
import { manualQuoteDay } from "../domain/services/manual-quote-pdf.js";
import { ManualQuoteAddressees } from "./manual-quote-addressees.js";
import type { ManualQuoteDocument } from "./manual-quote-documents.js";

/** Le modèle de l'e-mail « Votre devis ». */
export const QUOTE_NOTICE_TEMPLATE = "customer.quote-sent";

/**
 * **Demande l'e-mail « Votre devis DV-… »** (`plan-facture-libre.md`, § 2.12
 * decies) : un e-mail par adresse (`ManualQuoteAddressees`), le PDF rangé
 * joint PAR RÉFÉRENCE. `mail.send` : la demande s'écrit dans une transaction,
 * le bloc `mail` envoie après la validation. La clé d'idempotence est le
 * devis, sa révision et l'identifiant stable du destinataire, jamais son
 * adresse. Un acheteur ponctuel n'a ni espace client ni sujet `company`.
 *
 * @returns le nombre de demandes écrites : 0 quand personne n'est à prévenir.
 */
@Injectable()
export class ManualQuoteNoticeSender {
  constructor(
    private readonly addressees: ManualQuoteAddressees,
    private readonly uow: UnitOfWork,
    private readonly mail: Mail,
  ) {}

  async send(quote: ManualQuoteState, document: ManualQuoteDocument): Promise<number> {
    const recipients = await this.addressees.of(quote);
    if (recipients.length === 0) {
      return 0;
    }
    const accountless = quote.buyer.kind !== "company";
    const subjects: readonly MailSubject[] = [
      { type: "manual_quote", id: quote.id },
      ...(quote.buyer.kind === "company"
        ? [{ type: "company" as const, id: quote.buyer.companyId }]
        : []),
    ];
    const data = {
      quoteNumber: quote.number,
      sellerName: document.sellerName,
      buyerName: quote.buyerName,
      issuedOn: noticeDay(manualQuoteDay(quote)),
      validUntil: noticeDay(quote.validUntil),
      total: noticeAmount(quote.amounts.vat.totalCents),
      document: {
        fileName: document.fileName,
        pdfStored: { store: "customer-documents" as const, key: document.key },
      },
      accountless,
      locale: DEFAULT_MAIL_LOCALE,
    };
    await this.uow.run(async () => {
      for (const recipient of recipients) {
        await this.mail.send({
          template: QUOTE_NOTICE_TEMPLATE,
          to: recipient.email,
          data,
          subjects,
          idempotencyKey: `manual_quote.notice:${quote.id}:${String(quote.revision)}:${recipient.id}`,
        });
      }
    });
    return recipients.length;
  }
}
