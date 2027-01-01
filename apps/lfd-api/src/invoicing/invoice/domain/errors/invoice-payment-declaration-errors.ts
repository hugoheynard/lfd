import { BusinessError, TechnicalError } from "../../../../platform/shared/errors/app-error.js";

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

/**
 * Retirer demande une déclaration d'impayé en vigueur : sans elle, un rejet
 * bancaire ou une carte non réglée rend la facture impayée, et un retrait n'y
 * changerait rien.
 */
export class NoUnpaidDeclarationToWithdrawError extends BusinessError {
  constructor(readonly invoiceNumber: string) {
    super(
      "invoicing.invoice.no_unpaid_declaration",
      `${invoiceNumber} n'a pas de déclaration d'impayé à retirer : elle a peut-être déjà été retirée. ` +
        "Rechargez la page pour voir son état.",
    );
  }
}

/** Un état que ce code ne connaît pas : le lire « payée » par défaut masquerait un impayé. */
export class UnknownPaymentDeclarationStateError extends TechnicalError {
  constructor(state: string) {
    super(
      "invoicing.invoice.payment_declaration_state_unknown",
      `État de règlement inconnu en base : « ${state} ».`,
    );
  }
}
