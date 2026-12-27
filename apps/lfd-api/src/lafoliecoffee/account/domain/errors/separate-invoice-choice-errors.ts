import { SEPARATE_INVOICE_CHOICE_ERRORS } from "@lfd/contracts";

import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * **Le choix ouvert sur un site payé par son principal** (409) : la passation
 * le lit sur le payeur, il ne servirait donc à rien ici. Le principal est nommé,
 * c'est sur sa fiche que le geste se fait.
 */
export class SeparateInvoiceChoicePaidByPrincipalError extends BusinessError {
  constructor(siteName: string, payerName: string) {
    super(
      SEPARATE_INVOICE_CHOICE_ERRORS.paidByPrincipal,
      `Les factures de ${siteName} sont payées par ${payerName} : « Ce client peut demander une ` +
        `facture à part » s'ouvre sur la fiche de ${payerName}, et vaut alors pour les sites ` +
        "qu'il paie. Rien n'est enregistré.",
    );
  }
}

/**
 * **Le choix ouvert sur un de nos restaurants** (409) : ses commandes sont
 * internes et sans facture, la case ne paraîtrait jamais à son panier.
 */
export class SeparateInvoiceChoiceInHouseError extends BusinessError {
  constructor(companyName: string) {
    super(
      SEPARATE_INVOICE_CHOICE_ERRORS.inHouse,
      `${companyName} est un de nos restaurants : ses commandes sont internes et sans facture, ` +
        "il n'y a donc rien à facturer à part. Rien n'est enregistré.",
    );
  }
}
