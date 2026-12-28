import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/** La case n'est pas cochée. */
export class TermsNotAcceptedError extends DomainError {
  constructor() {
    super(
      "folie_event.terms.not_accepted",
      "Cochez la case des conditions pour continuer : elles se lisent par le lien à côté.",
    );
  }
}

/** Le texte, ou ce que la soirée impose à l'entrée, a changé depuis que l'écran l'a montré. */
export class TermsChangedError extends BusinessError {
  constructor() {
    super(
      "folie_event.terms.changed",
      "Les conditions viennent de changer : relisez-les, puis cochez la case de nouveau.",
    );
  }
}

/** La société n'a pas de CGV : elle ne peut rien vendre. */
export class SalesTermsMissingError extends BusinessError {
  constructor() {
    super(
      "folie_event.terms.sales_terms_missing",
      "Cette soirée ne peut pas encore être payée : l'organisateur doit publier ses conditions de vente. Réessayez plus tard.",
    );
  }
}
