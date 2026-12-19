import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** La facture d'une commande est encore refusée : ce qui manque, pour le corriger. */
export class PurchaseInvoiceStillRefusedError extends BusinessError {
  constructor(readonly reasons: readonly string[]) {
    super(
      "folie_event.invoice.still_refused",
      `La facture de cette commande est encore refusée : ${reasons.join(" ")} Corrigez, puis reprenez-la.`,
    );
  }
}

/** Reprendre la facture d'une commande qui n'en a pas : ni payée avec des billets, ni rendue. */
export class PurchaseNotInvoicedError extends BusinessError {
  constructor() {
    super(
      "folie_event.invoice.not_invoiced",
      "Cette commande n'a pas de facture à émettre : elle n'est pas payée avec des billets. Rechargez « Factures à reprendre ».",
    );
  }
}

/** « Payer » refuse : la facture de cet acheteur ne pourrait pas s'émettre. */
export class BuyerNotInvoiceableError extends BusinessError {
  constructor(readonly reasons: readonly string[]) {
    super(
      "folie_event.invoice.buyer_not_invoiceable",
      `La facture de cet achat ne pourrait pas s'émettre : ${reasons.join(" ")} Corrigez l'adresse de facturation, puis payez.`,
    );
  }
}

/** Aucune facture derrière ce lien : jeton faux, billets sans commande, ou facture pas encore émise. */
export class PurchaseInvoiceNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.invoice.not_found",
      "Aucune facture n'est disponible pour ce lien : elle arrive quelques minutes après le paiement. Réessayez plus tard, ou écrivez à l'organisateur.",
    );
  }
}
