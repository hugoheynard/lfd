import {
  INVOICE_PAYMENT_SUBJECT,
  isCardToPay,
  type Invoice,
} from "../../../invoicing/channels/body/index.js";
import { InvoiceById, invoiceOfRecord } from "../../../invoicing/channels/readings/index.js";
import type { CardSubject } from "../../../payment/channels/subjects/index.js";
import { InvoiceNotFoundError } from "../domain/errors/invoice-access-errors.js";
import { InvoiceNotPaidByLinkError } from "../domain/errors/invoice-card-link-errors.js";

/** Le sujet `invoice` d'une facture, tel que le canal des liens le passe. */
export function invoiceSubject(invoiceId: string): CardSubject {
  return { type: INVOICE_PAYMENT_SUBJECT, id: invoiceId };
}

/**
 * La pièce, si elle se paie par carte sur un lien — la garde commune des
 * gestes sur le lien d'une facture.
 *
 * @throws {InvoiceNotFoundError} aucune pièce sous cet identifiant.
 * @throws {InvoiceNotPaidByLinkError} une pièce d'un autre moyen, ou un avoir.
 */
export async function cardToPayInvoiceOrFail(
  invoices: InvoiceById,
  invoiceId: string,
): Promise<Invoice> {
  const invoice = await invoiceOfRecord(await invoices.byId(invoiceId));
  if (invoice === null) {
    throw new InvoiceNotFoundError(invoiceId);
  }
  if (invoice.isCreditNote || !isCardToPay(invoice.toState())) {
    throw new InvoiceNotPaidByLinkError(invoice.number);
  }
  return invoice;
}
