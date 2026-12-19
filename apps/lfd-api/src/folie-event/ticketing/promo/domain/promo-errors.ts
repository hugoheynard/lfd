import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Un code mal formé : sa remise, ses tarifs, son maximum ou sa fenêtre. */
export class InvalidPromoCodeError extends DomainError {
  constructor(reason: string) {
    super("folie_event.promo_code.invalid", reason);
  }
}

/** Un code en service porte déjà ces lettres pour cet événement (`promo_code_unique_per_event`). */
export class PromoCodeTakenError extends BusinessError {
  constructor(code: string) {
    super(
      "folie_event.promo_code.taken",
      `Le code ${code} existe déjà pour cet événement : choisissez d'autres lettres, ou archivez l'ancien code d'abord.`,
    );
  }
}

/** Un code archivé ne se modifie plus. */
export class PromoCodeArchivedError extends BusinessError {
  constructor() {
    super(
      "folie_event.promo_code.archived",
      "Ce code est archivé : il ne se modifie plus. Créez un nouveau code si la remise doit revenir.",
    );
  }
}

/** Baisser le maximum sous les utilisations déjà prises les rendrait fausses. */
export class PromoCodeMaxBelowUsedError extends BusinessError {
  constructor(used: number) {
    super(
      "folie_event.promo_code.max_below_used",
      `Ce code a déjà servi ${String(used)} fois (en cours ou payées) : son maximum ne descend pas en dessous. Archivez-le pour l'arrêter.`,
    );
  }
}

/** L'événement est inconnu, ou hors des sociétés de la personne. */
export class PromoEventNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.promo_code.event_not_found",
      "Cet événement n'existe pas, ou n'est pas d'une société que vous gérez.",
    );
  }
}

/** Le code est inconnu, ou hors du mur. */
export class PromoCodeNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.promo_code.not_found",
      "Ce code promo n'existe pas pour cet événement : rechargez la liste des codes.",
    );
  }
}

/**
 * Un code inconnu, archivé ou hors de sa fenêtre : la même réponse pour tous,
 * pour ne pas laisser deviner les codes qui existent.
 */
export class PromoCodeNotValidError extends DomainError {
  constructor() {
    super(
      "folie_event.promo_code.not_valid",
      "Ce code n'est pas valable pour cette soirée : vérifiez son orthographe et ses dates de validité.",
    );
  }
}

/** Le code a servi autant de fois que prévu : la dernière utilisation est partie. */
export class PromoCodeUsedUpError extends BusinessError {
  constructor() {
    super(
      "folie_event.promo_code.used_up",
      "Ce code a déjà servi autant de fois que prévu : continuez sans code, ou essayez-en un autre.",
    );
  }
}

/** Une sélection ne porte qu'un code. */
export class PromoAlreadyAppliedError extends BusinessError {
  constructor(code: string) {
    super(
      "folie_event.promo_code.already_applied",
      `Cette sélection porte déjà le code ${code} : un seul code par sélection.`,
    );
  }
}

/**
 * Une remise qui mènerait un billet payant à 0 € (`plan-e4.md`, § 13) : pour
 * faire moins, on offre le billet.
 */
export class PromoCodeMakesFreeError extends DomainError {
  constructor(ticketTypes: readonly string[]) {
    super(
      "folie_event.promo_code.makes_free",
      `Cette remise rendrait gratuit ${ticketTypes.map((name) => `« ${name} »`).join(", ")} : un code laisse au moins un centime à payer. Baissez la remise, posez un plancher au tarif, ou offrez le billet depuis la liste des inscrits.`,
    );
  }
}

/** Le code posé rendrait gratuite une place gardée : son tarif a baissé depuis. */
export class PromoCodeMakesSelectionFreeError extends BusinessError {
  constructor() {
    super(
      "folie_event.promo_code.makes_selection_free",
      "Ce code rendrait gratuite une de vos places, ce qu'il ne fait pas : continuez sans code, ou écrivez-nous.",
    );
  }
}
