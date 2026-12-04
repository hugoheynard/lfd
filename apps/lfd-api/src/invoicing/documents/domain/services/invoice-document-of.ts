import type { InvoiceDocument } from "../entities/invoice-document.types.js";
import type { InvoiceState } from "../../../invoice/domain/entities/invoice.types.js";

/**
 * **Ce que le rendu lit d'une pièce** : son corps v2, tel quel
 * (`le-bloc-invoicing.md`, § 5). Le rendu ne connaît pas d'autre forme.
 */
export function invoiceDocumentOf(state: InvoiceState): InvoiceDocument {
  const { bodyVersion: _version, ...document } = state;
  return document;
}
