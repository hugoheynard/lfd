import type { ContentLocale } from "@lfd/contracts";
import { sanitiseSubject, type LayoutRow, type RenderedMail } from "@lfd/mailer";

import type { CreditNoteIssuedCopy } from "./copy/mail-copy.model.js";
import { fill, mailCopyOf } from "./copy/mail-copy.js";
import type { InvoiceMailDocument, InvoiceShell } from "./invoice-issued-mail.js";

/**
 * Les données de l'e-mail **« Votre avoir AV-… »** — l'avoir d'une facture
 * libre (`documentation/comptabilite/facturation/plan-facture-libre.md`,
 * § 2.12 nonies), calqué sur « Votre facture » : mêmes destinataires, PDF
 * joint, rien à calculer dans le gabarit. Les avoirs d'une facture de bons
 * n'envoient rien.
 */
export interface CreditNoteIssuedMailData {
  readonly creditNoteNumber: string;
  /** La facture que l'avoir corrige. */
  readonly invoiceNumber: string;
  readonly sellerName: string;
  readonly buyerName: string;
  /** « mercredi 30 septembre 2026 ». */
  readonly issuedOn: string;
  /** « 123,45 € », le TTC de l'avoir. */
  readonly total: string;
  /** Le motif imprimé sur l'avoir ; `null` : aucun. */
  readonly reason: string | null;
  /** Le lien vers « Mes factures » ; vide pour un acheteur sans espace client. */
  readonly invoicesUrl: string;
  /** Le PDF/A-3 Factur-X de l'avoir, ou `null` : rendu en échec, l'e-mail part sans. */
  readonly document: InvoiceMailDocument | null;
  /** L'acheteur n'a pas d'espace client : le pied n'en parle pas. */
  readonly accountless: boolean;
  readonly locale: ContentLocale;
}

/** Le rendu : le numéro, la facture corrigée, le montant, le motif. */
export function renderCreditNoteIssuedMail(
  data: CreditNoteIssuedMailData,
  shell: InvoiceShell,
): RenderedMail {
  const copy = mailCopyOf(data.locale)["customer.credit-note-issued"];
  const title = fill(copy.title, { number: data.creditNoteNumber });
  return {
    subject: sanitiseSubject(fill(copy.subject, { title, seller: data.sellerName })),
    ...shell({
      kicker: copy.kicker,
      title,
      body: bodyOf(data, copy),
      rows: rowsOf(data, copy),
      ...(data.invoicesUrl === "" ? {} : { cta: { label: copy.cta, url: data.invoicesUrl } }),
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

function bodyOf(data: CreditNoteIssuedMailData, copy: CreditNoteIssuedCopy): string {
  const intro = fill(copy.intro, {
    seller: data.sellerName,
    number: data.creditNoteNumber,
    invoice: data.invoiceNumber,
    buyer: data.buyerName,
    total: data.total,
  });
  return (
    `${copy.greeting}\n\n${intro}` + (data.document === null ? "" : `\n\n${copy.attachedNote}`)
  );
}

function rowsOf(data: CreditNoteIssuedMailData, copy: CreditNoteIssuedCopy): readonly LayoutRow[] {
  return [
    { label: copy.creditNoteLabel, value: data.creditNoteNumber },
    { label: copy.invoiceLabel, value: data.invoiceNumber },
    { label: copy.dateLabel, value: data.issuedOn },
    { label: copy.addressedToLabel, value: data.buyerName },
    ...(data.reason === null ? [] : [{ label: copy.reasonLabel, value: data.reason }]),
    { label: copy.totalLabel, value: data.total, strong: true },
  ];
}
