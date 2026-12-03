import type { InvoiceDocument } from "../entities/invoice-document.types.js";
import type { InvoiceState } from "../../../invoice/domain/entities/invoice.types.js";
import { translateV1Document } from "../../../invoice/legacy-v1/translate-v1-body.js";

/**
 * **Ce que le rendu lit d'une pièce** : son corps v2 — tel quel pour une
 * pièce v2, traduit pour une pièce v1 (`plan-bloc-invoicing.md`, § 5.3).
 * Le rendu ne connaît pas d'autre forme.
 */
export function invoiceDocumentOf(state: InvoiceState): InvoiceDocument {
  if (state.bodyVersion === 2) {
    const { bodyVersion: _version, ...document } = state;
    return document;
  }
  return translateV1Document(state);
}
