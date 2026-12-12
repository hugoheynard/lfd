import type { ContentLocale } from "@lfd/contracts";
import { sanitiseSubject, type LayoutRow, type RenderedMail } from "@lfd/mailer";

import type { QuoteSentCopy } from "./copy/mail-copy.model.js";
import { fill, mailCopyOf } from "./copy/mail-copy.js";
import type { InvoiceMailDocument, InvoiceShell } from "./invoice-issued-mail.js";

/**
 * Les données de l'e-mail **« Votre devis DV-… »** — le devis libre
 * (`documentation/comptabilite/facturation/plan-facture-libre.md`, § 2.12
 * decies), calqué sur « Votre facture » : le PDF joint, rien à calculer dans
 * le gabarit. Aucun lien : un devis n'est pas dans l'espace client.
 */
export interface QuoteSentMailData {
  readonly quoteNumber: string;
  readonly sellerName: string;
  readonly buyerName: string;
  /** « mercredi 30 septembre 2026 », le jour du devis. */
  readonly issuedOn: string;
  /** « vendredi 30 octobre 2026 », le dernier jour où il vaut. */
  readonly validUntil: string;
  /** « 123,45 € », le TTC du devis. */
  readonly total: string;
  /** Le PDF du devis, ou `null` : l'e-mail part sans. */
  readonly document: InvoiceMailDocument | null;
  /** L'acheteur n'a pas d'espace client : le pied n'en parle pas. */
  readonly accountless: boolean;
  readonly locale: ContentLocale;
}

/** Le rendu : le numéro, la validité, le montant. */
export function renderQuoteSentMail(data: QuoteSentMailData, shell: InvoiceShell): RenderedMail {
  const copy = mailCopyOf(data.locale)["customer.quote-sent"];
  const title = fill(copy.title, { number: data.quoteNumber });
  return {
    subject: sanitiseSubject(fill(copy.subject, { title, seller: data.sellerName })),
    ...shell({
      kicker: copy.kicker,
      title,
      body: bodyOf(data, copy),
      rows: rowsOf(data, copy),
      footer: data.accountless ? copy.accountlessFooter : copy.footer,
    }),
    ...(data.document === null
      ? {}
      : {
          attachments: [
            {
              filename: data.document.fileName,
              contentBase64: data.document.pdfBase64,
              contentType: "application/pdf",
            },
          ],
        }),
  };
}

function bodyOf(data: QuoteSentMailData, copy: QuoteSentCopy): string {
  const intro = fill(copy.intro, {
    seller: data.sellerName,
    number: data.quoteNumber,
    buyer: data.buyerName,
    total: data.total,
    validUntil: data.validUntil,
  });
  return (
    `${copy.greeting}\n\n${intro}` + (data.document === null ? "" : `\n\n${copy.attachedNote}`)
  );
}

function rowsOf(data: QuoteSentMailData, copy: QuoteSentCopy): readonly LayoutRow[] {
  return [
    { label: copy.quoteLabel, value: data.quoteNumber },
    { label: copy.dateLabel, value: data.issuedOn },
    { label: copy.validUntilLabel, value: data.validUntil },
    { label: copy.addressedToLabel, value: data.buyerName },
    { label: copy.totalLabel, value: data.total, strong: true },
  ];
}
