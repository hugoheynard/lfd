/**
 * **Les documents de la facture** — le PDF d'une pièce émise
 * (`InvoiceDocuments`), sa relecture contrôlée, ses erreurs, et le
 * vocabulaire imprimé (montants, dates, conditions d'échéance) qu'une
 * application reprend dans ses phrases et ses propres documents.
 *
 * **La planche du devis de période** — un document de l'application, mis en
 * page comme une facture — compose les briques de mise en page que le bloc
 * publie ici (feuille, lignes, totaux, PDF/A-3, polices). Une seule mise en
 * page : un devis qui dériverait de la facture qu'il annonce mentirait au
 * client.
 */
export { InvoiceDocuments } from "./invoice-documents.js";
export {
  readInvoiceDocument,
  sha256Hex,
  type InvoiceDocument,
} from "../../documents/application/invoice-document-support.js";
export type { InvoiceDocumentLine } from "../../documents/domain/entities/invoice-document.types.js";
export * from "../../documents/domain/errors/invoice-document-errors.js";
export * from "../../documents/domain/ports/invoice-font-source.js";
export * from "../../documents/domain/services/invoice-pdf-wording.js";
export * from "../../documents/domain/services/facturx-mentions.js";
export * from "../../documents/domain/services/public-invoice-due.js";
export { invoiceDocumentOf } from "../../documents/domain/services/invoice-document-of.js";
export {
  billingFramework,
  FACTURX_EN16931_PROFILE,
  renderDocumentXml,
  renderFacturXml,
} from "../../documents/domain/services/facturx-xml.js";
export { facturXArithmeticViolations } from "../../documents/domain/services/facturx-arithmetic.js";
export { admittedVatGapCents } from "../../documents/domain/services/facturx-vat-gap.js";
export { addressCountryCode, buyerParty } from "../../documents/domain/services/facturx-parties.js";
export * from "../../documents/domain/services/invoice-pdf.js";
export * from "../../documents/domain/services/invoice-pdf-sheet.js";
export * from "../../documents/domain/services/invoice-pdf-lines.js";
export { lineMentionsOf } from "../../documents/domain/services/invoice-line-allowance.js";
export * from "../../documents/domain/services/invoice-pdf-summary.js";
export * from "../../documents/domain/services/facturx-pdf-document.js";
export { specimenInvoice } from "./specimen-invoice.js";
