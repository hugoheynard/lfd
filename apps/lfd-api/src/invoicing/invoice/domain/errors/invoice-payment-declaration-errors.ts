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

/**
 * Une facture acquittée (payée par carte à la commande, en entier) ne se
 * déclare pas impayée : l'argent est reçu, et le dire impayé ferait relancer
 * un client qui a payé. « Payée » reste permis — il ne contredit rien.
 */
export class AcquittedInvoiceUnpaidDeclarationError extends BusinessError {
  constructor(readonly invoiceNumber: string) {
    super(
      "invoicing.invoice.acquitted_cannot_be_unpaid",
      "Cette facture a été payée par carte à la commande : elle ne peut pas être déclarée impayée. " +
        "Un remboursement passe par un avoir.",
    );
  }
}
