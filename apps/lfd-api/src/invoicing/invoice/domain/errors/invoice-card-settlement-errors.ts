import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * **Un règlement par carte mal formé** : un montant qui n'est pas un entier
 * positif, un remboursé hors de ce qui a été encaissé. Un défaut de câblage
 * de l'appelant, jamais une saisie.
 */
export class InvalidInvoiceCardSettlementError extends DomainError {
  constructor(invoiceId: string, reason: string) {
    super(
      "invoicing.card_settlement.invalid",
      `Le règlement par carte de la facture ${invoiceId} est refusé : ${reason}. ` +
        "Vérifier le paiement chez le prestataire avant de le rejouer.",
    );
  }
}

/**
 * **Cette facture ne se règle pas par un lien de paiement** : seule une
 * facture à payer par carte (moyen 48, sans montant déjà payé) en a un. Un
 * lien ouvert pour une autre pièce est une faute de l'appelant.
 */
export class InvoiceNotPayableByCardError extends BusinessError {
  constructor(readonly invoiceNumber: string) {
    super(
      "invoicing.card_settlement.not_payable_by_card",
      `La facture ${invoiceNumber} ne se règle pas par carte : seule une facture émise au moyen ` +
        "« carte bancaire, par lien » se paie par sa page. Révoquer ce lien depuis la fiche de la " +
        "facture ; le client règle par le moyen imprimé sur sa facture.",
    );
  }
}
