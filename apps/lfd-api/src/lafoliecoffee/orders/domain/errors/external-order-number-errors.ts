import { EXTERNAL_ORDER_NUMBER_ERRORS } from "@lfd/contracts";

import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * **Une référence de commande mal formée** (400) : trop longue, ou un
 * caractère non imprimable (un retour à la ligne collé avec elle). Le
 * message nomme la règle.
 */
export class InvalidExternalOrderNumberError extends DomainError {
  constructor(rule: string) {
    super(
      EXTERNAL_ORDER_NUMBER_ERRORS.invalid,
      `La référence de commande n'est pas valable : ${rule}. Corrigez-la, puis validez de nouveau.`,
    );
  }
}

/**
 * **Une référence envoyée pour une société qui n'en donne pas** (409) : son
 * réglage n'est pas coché. Refusée plutôt qu'ignorée, pour que rien ne se
 * perde en silence (§ 2).
 */
export class ExternalOrderNumberNotAcceptedError extends BusinessError {
  constructor() {
    super(
      EXTERNAL_ORDER_NUMBER_ERRORS.notAccepted,
      "Ce client ne donne pas de référence de commande : cochez « Ce client donne une " +
        "référence de commande » sur sa fiche, ou videz le champ de la référence, puis validez " +
        "de nouveau.",
    );
  }
}

/**
 * **La référence d'une commande que la comptabilité a prise ne change plus**
 * (409) : la facture l'a figée, ou va le faire (lot, règlement). Le message
 * renvoie à la comptabilité, comme celui de l'engagement budgétaire.
 */
export class ExternalOrderNumberAlreadyInvoicedError extends BusinessError {
  constructor(orderNumber: string, invoiceNumber: string | null) {
    super(
      EXTERNAL_ORDER_NUMBER_ERRORS.alreadyInvoiced,
      invoiceNumber === null
        ? `La commande ${orderNumber} est déjà engagée en comptabilité : sa référence de ` +
            "commande ne change plus. Voyez avec la comptabilité."
        : `La commande ${orderNumber} est déjà facturée (${invoiceNumber}) : sa référence de ` +
            "commande ne change plus. Voyez avec la comptabilité.",
    );
  }
}

/**
 * **La commande attend son numéro d'engagement sur un devis de période**
 * (409) : le devis la porte telle quelle, et l'émission qui suivra le devis
 * reprendra ce qu'il a figé (§ 4).
 */
export class ExternalOrderNumberInPeriodQuoteError extends BusinessError {
  constructor(orderNumber: string, quoteNumber: string) {
    super(
      EXTERNAL_ORDER_NUMBER_ERRORS.inPeriodQuote,
      `La commande ${orderNumber} est dans le devis de période ${quoteNumber}, en attente de son ` +
        "numéro d'engagement : sa référence de commande ne change pas tant que le devis attend. " +
        "Voyez avec la comptabilité.",
    );
  }
}
