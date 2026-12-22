/**
 * **Ce que la facture publie** — les faits durables du bloc, écrits dans la
 * boîte d'envoi dans la transaction de l'émission. Leurs valeurs
 * (`invoice.issued`, `invoice.credit_note_issued`…) sont des valeurs écrites :
 * elles ne se renomment pas. Une application qui en écoute un l'écoute par un
 * `@DurableHandler` (porte `durable-cross-block`).
 */
export {
  INVOICE_ISSUED,
  InvoiceIssuedFact,
  InvoiceIssuedPayloadError,
} from "../../invoice/domain/events/invoice-issued.fact.js";
export {
  CREDIT_NOTE_ISSUED,
  CreditNoteIssuedFact,
} from "../../invoice/domain/events/credit-note-issued.fact.js";
export {
  INVOICE_SETTLED_BY_CARD,
  InvoiceSettledByCardFact,
} from "../../invoice/domain/events/invoice-settled-by-card.fact.js";
export {
  INVOICE_ISSUANCE_FACTS,
  ISSUER_FACTS,
} from "../../invoice/domain/events/invoicing-facts.js";
