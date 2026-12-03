/**
 * **Ce que les applications demandent à la facture** — émettre, juger une
 * demande, créditer, ouvrir l'émetteur d'une société — et ce qu'elles
 * reçoivent en retour : les refus par codes, que l'application traduit en
 * phrases (`plan-bloc-invoicing.md`, § 3).
 */
export { Invoices } from "./invoices.js";
export { IssuerOpening } from "./issuer-opening.js";
export type {
  CreditNoteRequest,
  InvoiceRequest,
} from "../../invoice/domain/entities/invoice-request.js";
export { InvoiceRequestRefusedError } from "../../invoice/domain/errors/invoice-request-refused.error.js";
export {
  CreditNoteRequestRefusedError,
  type CreditNoteRefusalCode,
} from "../../invoice/domain/errors/credit-note-request-errors.js";
export * from "../../invoice/domain/services/invoice-request-refusals.js";
export { partyRefusals } from "../../invoice/domain/entities/invoice-parties.js";
export {
  composedInvoiceSeller,
  invoiceSellerFactsOf,
  type ComposedInvoiceSeller,
  type SellerCreditor,
  type SellerIdentity,
} from "../../invoice/domain/services/invoice-seller-composition.js";
