/**
 * **Ce que la facture sait répondre** — les lectures nommées du bloc
 * `invoicing`, que les applications composent sans lire `invoice`,
 * `invoice_reference` ni `invoice_issuer`. Un port étroit par capacité :
 *
 * - `InvoiceById` — le corps entier d'une pièce, ou de plusieurs ;
 * - `InvoiceHeaders` — la tête de plusieurs pièces, par identifiant ;
 * - `PayerInvoices` — les pièces d'un payeur ∪ celles que l'appelant ajoute ;
 * - `EntityYearInvoices` — la suite des pièces d'une société pour une année ;
 * - `InvoiceRecap` — les pièces émises entre deux jours ;
 * - `IssuedCreditNotes` — les avoirs émis dans une période ;
 * - `IssuerSettings` — les réglages d'émission de plusieurs sociétés ;
 * - `InvoiceDownloads` — qui a téléchargé chaque pièce, et quand ;
 * - `BuyerFormInvoices` — les factures dont l'acheteur a une forme juridique donnée ;
 * - `TransferInvoiceCandidates` — les factures au virement à rapprocher.
 *
 * Une jointure entre les tables du bloc et celles d'une application se coupe
 * en deux : l'application lit ses tables, en tire des identifiants, et
 * demande ici. Cf. `documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 4.
 */
export { BuyerFormInvoices, type BuyerFormInvoicesQuery } from "./buyer-form-invoices.js";
export { EntityYearInvoices } from "./entity-year-invoices.js";
export { InvoiceDownloads, type InvoiceDownloadEntry } from "./invoice-downloads.js";
export { InvoiceById } from "./invoice-by-id.js";
export { InvoiceHeaders } from "./invoice-headers.js";
export { InvoiceRecap } from "./invoice-recap.js";
export type { InvoiceHeader, InvoiceRecord, InvoiceReferenceRecord } from "./invoice-record.js";
export { IssuedCreditNotes } from "./issued-credit-notes.js";
export { IssuerSettings, type IssuerSettingsRecord } from "./issuer-settings.js";
export { PayerInvoices, type PayerInvoicesQuery } from "./payer-invoices.js";
export {
  TransferInvoiceCandidates,
  type PayerAtEntity,
  type TransferInvoiceCandidatesQuery,
} from "./transfer-invoice-candidates.js";

/**
 * Les pièces rebâties en agrégats, à lire par leurs getters : `InvoiceReader`
 * (une pièce, celles d'un payeur, celles d'une société pour une année) et
 * `invoicesOfRecords`, qui relit les enregistrements des lectures nommées.
 * Les déclarations de règlement sont au bloc ; il en publie la lecture.
 */
export { InvoiceReader } from "../../invoice/domain/ports/invoice.reader.js";
export {
  invoiceOfRecord,
  invoicesOfRecords,
} from "../../invoice/infrastructure/invoice-records.js";
export {
  InvoicePaymentDeclarationsReader,
  type InvoicePaymentDeclaration,
} from "../../invoice/domain/ports/invoice-payment-declarations.js";

/**
 * Les formes figées de l'acheteur et du moyen de paiement d'un en-tête
 * (`InvoiceHeader.buyer`, `InvoiceHeader.paymentMeans`), pour qui les relit.
 */
export {
  invoiceBuyerSchema,
  invoicePaymentMeansSchema,
} from "../../invoice/infrastructure/invoice-json.schema.js";
