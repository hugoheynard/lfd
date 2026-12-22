import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * **Rien à rembourser au-delà de ce que la facture garde** : le paiement par
 * carte qui l'a réglée ne dépasse pas son reste dû, ou un remboursement en
 * cours rend déjà l'écart.
 */
export class NoInvoiceOverpaymentError extends BusinessError {
  constructor(readonly number: string) {
    super(
      "accounting.invoice_overpayment.nothing_to_refund",
      `La facture ${number} n'a pas de trop-perçu à rembourser : le paiement par carte ne ` +
        `dépasse pas ce qu'elle doit, ou un remboursement en cours le rend déjà. Consultez ` +
        `les remboursements du paiement avant de recommencer.`,
    );
  }
}

/**
 * **« Rembourser le trop-perçu » ne vise qu'une facture réglée par son lien** :
 * une autre pièce se corrige par un avoir.
 */
export class InvoiceNotSettledByCardError extends BusinessError {
  constructor(readonly invoiceId: string) {
    super(
      "accounting.invoice_overpayment.not_settled_by_card",
      `La pièce ${invoiceId} n'est pas une facture réglée par carte sur son lien : il n'y a ` +
        `pas de paiement par carte à rembourser. Un écart sur une autre pièce se corrige par ` +
        `un avoir.`,
    );
  }
}

/** **Seule une facture à payer par carte a un lien** : les autres se règlent autrement. */
export class InvoiceNotPaidByLinkError extends BusinessError {
  constructor(readonly number: string) {
    super(
      "accounting.invoice_card_link.not_card_to_pay",
      `La facture ${number} ne se paie pas par carte sur un lien : son moyen est figé sur la ` +
        `pièce. Pour un paiement par carte ponctuel, créez une demande de paiement libre.`,
    );
  }
}

/** **Une facture réglée n'a plus de lien à rouvrir** : il n'y a plus rien à payer. */
export class InvoiceAlreadySettledByCardError extends BusinessError {
  constructor(readonly number: string) {
    super(
      "accounting.invoice_card_link.already_settled",
      `La facture ${number} est déjà réglée par carte : son lien ne se rouvre pas. Un écart ` +
        `se rembourse depuis la facture (« Rembourser le trop-perçu ») ou se corrige par un avoir.`,
    );
  }
}
