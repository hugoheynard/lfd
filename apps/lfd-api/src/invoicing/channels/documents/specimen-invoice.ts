import { Invoice, type IssueInvoiceInput } from "../../invoice/domain/entities/invoice.js";

/**
 * **Une pièce de démonstration**, jugée comme une vraie et jamais écrite :
 * la planche des documents et les spécimens la rendent sous un numéro qui
 * ne vient pas de la séquence. Les mêmes refus que l'émission — un spécimen
 * qui passerait là où une facture échoue montrerait un document impossible.
 *
 * @throws {InvoiceRequestRefusedError} les refus des parties, par codes.
 */
export function specimenInvoice(input: IssueInvoiceInput): Invoice {
  return Invoice.issue(input);
}
