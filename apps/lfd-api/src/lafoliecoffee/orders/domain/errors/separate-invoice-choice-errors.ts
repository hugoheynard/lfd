import { SEPARATE_INVOICE_CHOICE_ERRORS } from "@lfd/contracts";

import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * **Une facture à part demandée sans choisir le règlement au compte** (400) :
 * une commande payée par carte n'a pas de facture de période à séparer. Lu par
 * un CLIENT.
 */
export class SeparateInvoiceAccountRequiredError extends DomainError {
  constructor() {
    super(
      SEPARATE_INVOICE_CHOICE_ERRORS.accountRequired,
      "Une commande facturée à part se règle au compte. Choisissez le règlement au compte, ou " +
        "décochez « Facturer cette commande à part », puis validez de nouveau.",
    );
  }
}

/**
 * **Le choix n'est pas ouvert à ce client, ou ne l'est plus** (409). Lu par un
 * CLIENT : la phrase dit le geste de sortie, pas lequel de nos réglages refuse.
 */
export class SeparateInvoiceNotAcceptedError extends BusinessError {
  constructor() {
    super(
      SEPARATE_INVOICE_CHOICE_ERRORS.notAccepted,
      "Cette commande ne peut pas être facturée à part. Décochez « Facturer cette commande à " +
        "part », puis validez de nouveau : elle sera sur votre facture habituelle.",
    );
  }
}
