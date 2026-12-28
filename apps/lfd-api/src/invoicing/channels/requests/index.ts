/**
 * **Ce que les applications demandent à la facture** — émettre, juger une
 * demande, créditer, ouvrir l'émetteur d'une société, ranger le règlement
 * d'une facture par virement — et ce qu'elles
 * reçoivent en retour : les refus par codes, que l'application traduit en
 * phrases (`le-bloc-invoicing.md`, § 2).
 */
export { Invoices } from "./invoices.js";
export { StandaloneCreditNotes } from "./standalone-credit-notes.js";
export { InvoiceSettlements, type TransferSettlementRequest } from "./invoice-settlements.js";
export {
  InvoiceSettlementRefusedError,
  type InvoiceSettlementRefusalCode,
} from "../../invoice/domain/errors/invoice-settlement-errors.js";
export { IssuerOpening } from "./issuer-opening.js";
export type {
  CreditNoteRequest,
  InvoiceRequest,
  StandaloneCreditNoteRequest,
  StandaloneInvoiceRequest,
} from "../../invoice/domain/entities/invoice-request.js";
export type { StandaloneCreditAmount } from "../../invoice/domain/services/standalone-credit-note.js";
export {
  StandaloneCreditNoteRefusedError,
  type StandaloneCreditNoteRefusalCode,
} from "../../invoice/domain/errors/standalone-credit-note-errors.js";
export { InvoiceRequestRefusedError } from "../../invoice/domain/errors/invoice-request-refused.error.js";
export {
  CreditNoteRequestRefusedError,
  type CreditNoteRefusalCode,
} from "../../invoice/domain/errors/credit-note-request-errors.js";
export * from "../../invoice/domain/services/invoice-request-refusals.js";
export {
  isSellerRefusal,
  phraseOfSellerRefusal,
  sellerMissingToInvoice,
} from "../../invoice/domain/services/seller-refusal-phrases.js";
export { partyRefusals } from "../../invoice/domain/entities/invoice-parties.js";
export {
  composedInvoiceSeller,
  invoiceSellerFactsOf,
  type ComposedInvoiceSeller,
  type SellerCreditor,
  type SellerIdentity,
} from "../../invoice/domain/services/invoice-seller-composition.js";
