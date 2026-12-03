import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/** Un avoir n'appelle aucun paiement : il ne se déclare ni impayé ni payé. */
export class CreditNotePaymentDeclarationError extends BusinessError {
  constructor(readonly invoiceNumber: string) {
    super(
      "CREDIT_NOTE_PAYMENT_DECLARATION",
      `${invoiceNumber} est un avoir : il n'appelle aucun paiement, il ne se déclare ni impayé ni payé.`,
    );
  }
}
