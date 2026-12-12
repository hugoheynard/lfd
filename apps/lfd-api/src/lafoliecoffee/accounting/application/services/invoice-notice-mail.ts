import { COMPANY_BUYER_KIND, type Invoice } from "../../../../invoicing/channels/body/index.js";
import type { InvoiceDocument } from "../../../../invoicing/channels/documents/index.js";
import type { MailSubject } from "../../../../mail/channels/requests/mail-subject.js";

/** Le modèle de l'e-mail « Votre facture ». */
export const INVOICE_NOTICE_TEMPLATE = "customer.invoice-issued";

/** Le modèle de l'e-mail « Votre avoir » (l'avoir d'une facture libre). */
export const CREDIT_NOTE_NOTICE_TEMPLATE = "customer.credit-note-issued";

/** L'ancre de « Mes factures » dans `/mon-compte`. */
export const INVOICES_PATH = "/mon-compte#compte-invoices";

/** La pièce jointe par référence : le PDF rangé sous la clé de la pièce. */
export interface StoredNoticeDocument {
  readonly fileName: string;
  readonly pdfStored: { readonly store: "customer-documents"; readonly key: string };
}

/** Une société de l'annuaire : un acheteur ponctuel n'a ni espace client ni sujet `company`. */
export function isCompanyBuyer(piece: Invoice): boolean {
  return piece.toState().buyerKind === COMPANY_BUYER_KIND;
}

/**
 * La pièce jointe d'un avis : l'exemplaire rangé à l'émission, PAR RÉFÉRENCE à
 * sa clé, jamais des octets refaits (revue du service d'e-mails, cas 7). Pas
 * de PDF rendu (`null`) ou pas de clé : l'e-mail part sans.
 */
export function storedNoticeDocument(
  piece: Invoice,
  document: InvoiceDocument | null,
): StoredNoticeDocument | null {
  const key = document === null ? null : piece.toState().documentKey;
  return document === null || key === null
    ? null
    : { fileName: document.fileName, pdfStored: { store: "customer-documents", key } };
}

/**
 * Les sujets d'un avis de pièce : la pièce, sa société payeuse (pas un
 * acheteur ponctuel) et CHACUNE de ses commandes — la fiche d'une commande
 * retrouve ainsi sa facture (plan `le-sujet-des-e-mails.md`, règle 2).
 */
export function invoiceMailSubjects(
  piece: Invoice,
  orderIds: readonly string[],
): readonly MailSubject[] {
  const state = piece.toState();
  const payer: readonly MailSubject[] = isCompanyBuyer(piece)
    ? [{ type: "company", id: state.buyer.companyId }]
    : [];
  return [
    { type: "invoice", id: state.id },
    ...payer,
    ...orderIds.map((id) => ({ type: "order" as const, id })),
  ];
}
