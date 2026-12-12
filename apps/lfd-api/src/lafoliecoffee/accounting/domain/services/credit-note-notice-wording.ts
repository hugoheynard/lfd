import { INVOICE_BODY_V3, type InvoiceState } from "../../../../invoicing/channels/body/index.js";
import { noticeAmount, noticeDay } from "./collection-notice-wording.js";

/** Ce que l'e-mail « Votre avoir » imprime, mis en forme une fois. */
export interface CreditNoteNoticeContent {
  readonly creditNoteNumber: string;
  readonly invoiceNumber: string;
  readonly sellerName: string;
  readonly buyerName: string;
  readonly issuedOn: string;
  readonly total: string;
  readonly reason: string | null;
  readonly invoicesUrl: string;
  readonly accountless: boolean;
}

/**
 * Le contenu de l'e-mail d'un avoir (`plan-facture-libre.md`, § 2.12 nonies) :
 * son numéro, la facture qu'il corrige, son TTC et son motif imprimé (corps
 * v3). `null` pour une facture : ce n'est pas un avoir.
 *
 * @param invoicesUrl le lien « Mes factures », vide pour un acheteur sans espace client.
 */
export function creditNoteNoticeContent(
  state: InvoiceState,
  invoicesUrl: string,
  accountless: boolean,
): CreditNoteNoticeContent | null {
  if (state.correctedInvoiceNumber === null) {
    return null;
  }
  const reason = state.bodyVersion === INVOICE_BODY_V3 ? (state.creditReason ?? null) : null;
  return {
    creditNoteNumber: state.number,
    invoiceNumber: state.correctedInvoiceNumber,
    sellerName: state.seller.name,
    buyerName: state.buyer.name,
    issuedOn: noticeDay(state.issuedOn),
    total: noticeAmount(state.vat.totalCents),
    reason,
    invoicesUrl,
    accountless,
  };
}
