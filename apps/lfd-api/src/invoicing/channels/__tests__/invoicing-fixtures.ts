/**
 * **Les pièces de test que le bloc publie** pour les suites des applications
 * qui le lisent : une facture émise, une demande type, le vendeur et ses
 * faits, et les polices du rendu. Une suite de l'application construit ses
 * pièces ici, jamais en atteignant l'intérieur du bloc ; ce qu'elle reçoit
 * est ce que l'émission aurait produit.
 */
export * from "../../invoice/domain/entities/__tests__/invoice-fixtures.js";
export { TEST_FONTS } from "../../documents/domain/services/__tests__/invoice-fonts-fixture.js";
export { Invoice } from "../../invoice/domain/entities/invoice.js";
export type {
  IssueCreditNoteInput,
  IssueInvoiceInput,
} from "../../invoice/domain/entities/invoice.js";
export { InvoiceIssuerSettings } from "../../issuer/domain/entities/invoice-issuer-settings.js";
