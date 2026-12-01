import { EXTERNAL_ORDER_NUMBER_ERRORS } from "@lfd/contracts";

import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * **Un site qui n'est pas un site de la société réglée** (409) : le réglage
 * « concerne aussi ses sites » ne coche que les sites de ce principal. Le
 * site a pu être rattaché ailleurs depuis l'ouverture de l'écran. Il n'est
 * pas nommé : ce n'est pas un site que cette fiche connaît.
 */
export class ExternalOrderNumberForeignSiteError extends BusinessError {
  constructor(companyName: string) {
    super(
      EXTERNAL_ORDER_NUMBER_ERRORS.foreignSite,
      `Un des sites cochés n'est pas un site de ${companyName} : rien n'est enregistré. ` +
        "Rechargez la fiche pour relire ses sites, puis cochez de nouveau.",
    );
  }
}

/** **Le même site cité deux fois** dans un réglage (400) : les deux cases se contrediraient. */
export class ExternalOrderNumberRepeatedSiteError extends DomainError {
  constructor(siteName: string) {
    super(
      EXTERNAL_ORDER_NUMBER_ERRORS.repeatedSite,
      `Le site ${siteName} est cité deux fois dans le réglage « Ce client donne une référence ` +
        "de commande » : rien n'est enregistré. Rechargez la fiche, puis cochez chaque site une fois.",
    );
  }
}

/**
 * **« Concerne aussi ses sites » sur une société qui est elle-même un site**
 * (409) : l'héritage n'a qu'un étage, du principal à ses sites.
 */
export class ExternalOrderNumberSitesInheritOnSiteError extends BusinessError {
  constructor(siteName: string) {
    super(
      EXTERNAL_ORDER_NUMBER_ERRORS.sitesInheritOnSite,
      `${siteName} est un site : la case « concerne aussi ses sites » ne se coche que sur son ` +
        "principal. Rien n'est enregistré ; décochez-la, ou réglez les sites depuis la fiche du principal.",
    );
  }
}

/**
 * **« Comme le principal » sur une société qui n'est le site de personne**
 * (400) : un principal ou une société seule n'a pas de principal dont
 * hériter ; sa case dit oui ou non.
 */
export class ExternalOrderNumberOwnRequiredError extends DomainError {
  constructor(companyName: string) {
    super(
      EXTERNAL_ORDER_NUMBER_ERRORS.ownRequired,
      `${companyName} n'est le site d'aucun principal : « Ce client donne une référence de ` +
        "commande » se règle à oui ou à non, pas « comme le principal ». Rien n'est enregistré ; " +
        "cochez ou décochez la case.",
    );
  }
}
