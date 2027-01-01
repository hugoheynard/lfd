/**
 * **Ce que la facture sait répondre** — les lectures nommées du bloc
 * `invoicing`, que les applications composent sans lire `invoice`,
 * `invoice_reference` ni `invoice_issuer`. Un port étroit par capacité :
 *
 * - `InvoiceById` — le corps entier d'une pièce, ou de plusieurs ;
 * - `InvoiceHeaders` — la tête de plusieurs pièces, par identifiant ;
 * - `SelectedInvoiceHeaders` — parmi des identifiants, la tête de celles d'une sorte, d'une société, d'une période, d'un payeur ;
 * - `PayerInvoices` — les pièces d'un payeur ∪ celles que l'appelant ajoute ;
 * - `EntityYearInvoices` — la suite des pièces d'une société pour une année ;
 * - `EntityLedger` — les pièces d'une application par société, ventilées par taux ;
 * - `InvoicedPayers` — les payeurs facturés par une application, nommés par leur plus ancienne pièce ;
 * - `InvoiceRecap` — les pièces émises entre deux jours ;
 * - `IssuedCreditNotes` — les avoirs émis dans une période ;
 * - `IssuerSettings` — les réglages d'émission de plusieurs sociétés ;
 * - `IssuanceReadiness` — ce qui manque aux parties d'une facture, sans émettre ;
 * - `InvoiceDownloads` — qui a téléchargé chaque pièce, et quand ;
 * - `TransferInvoiceCandidates` — les factures au virement à rapprocher ;
 * - `InvoiceTransferSettlements` — les factures réglées par virement, par lot ou depuis un instant ;
 * - `InvoiceCardSettlements` — les factures à payer par carte réglées par leur lien, par lot ;
 * - `InvoiceCardRetentions` — ce qu'une facture réglée par carte garde de son paiement (le trop-perçu au-delà) ;
 * - `ChorusStandings` — l'état du dépôt Chorus d'une page de pièces.
 *
 * Une jointure entre les tables du bloc et celles d'une application se coupe
 * en deux : l'application lit ses tables, en tire des identifiants, et
 * demande ici. Cf. `documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 3.
 */
export { ChorusStandings } from "./chorus-standings.js";
export {
  EntityLedger,
  type LedgerPiece,
  type LedgerSettlement,
  type LedgerSettlementMeans,
  type LedgerVatShare,
} from "./entity-ledger.js";
export { EntityYearInvoices } from "./entity-year-invoices.js";
export { InvoiceDownloads, type InvoiceDownloadEntry } from "./invoice-downloads.js";
export { InvoicedPayers, type InvoicedPayer } from "./invoiced-payers.js";
export { InvoiceById } from "./invoice-by-id.js";
export { InvoiceHeaders } from "./invoice-headers.js";
export { InvoiceRecap } from "./invoice-recap.js";
export { InvoiceCardRetentions, type InvoiceCardRetention } from "./invoice-card-retentions.js";
export {
  InvoiceCardSettlements,
  type InvoiceCardSettlementRecord,
} from "./invoice-card-settlements.js";
export {
  InvoiceTransferSettlements,
  type InvoiceTransferSettlement,
} from "./invoice-transfer-settlements.js";
export { IssuanceReadiness, type IssuanceReadinessQuery } from "./issuance-readiness.js";
export type { InvoiceHeader, InvoiceRecord, InvoiceReferenceRecord } from "./invoice-record.js";
export { IssuedCreditNotes } from "./issued-credit-notes.js";
export { SelectedInvoiceHeaders, type InvoiceHeaderSelection } from "./selected-invoice-headers.js";
export { IssuerSettings, type IssuerSettingsRecord } from "./issuer-settings.js";
export { PayerInvoices, type PayerInvoicesQuery } from "./payer-invoices.js";
export {
  TransferInvoiceCandidates,
  type PayerAtEntity,
  type TransferInvoiceCandidatesQuery,
} from "./transfer-invoice-candidates.js";

/**
 * Les pièces rebâties en agrégats, à lire par leurs getters :
 * `invoicesOfRecords` relit les enregistrements des lectures nommées.
 * Les déclarations de règlement sont au bloc ; il en publie la lecture.
 */
export {
  invoiceOfRecord,
  invoicesOfRecords,
} from "../../invoice/infrastructure/invoice-records.js";
export {
  InvoicePaymentDeclarationsReader,
  type InvoicePaymentDeclaration,
} from "../../invoice/domain/ports/invoice-payment-declarations.js";
export { declaredStateOf } from "../../invoice/domain/services/declared-state.js";

/**
 * Les formes figées de l'acheteur et du moyen de paiement d'un en-tête
 * (`InvoiceHeader.buyer`, `InvoiceHeader.paymentMeans`), pour qui les relit.
 */
export {
  invoiceBuyerSchema,
  invoicePaymentMeansSchema,
} from "../../invoice/infrastructure/invoice-json.schema.js";

/**
 * L'état Chorus d'une pièce tel que toutes les vues le servent, depuis ce que
 * `ChorusStandings` rend ; `null` hors facture d'organisme public.
 */
export { chorusStatusViewOf } from "../../transmission/domain/services/chorus-status-view.js";
