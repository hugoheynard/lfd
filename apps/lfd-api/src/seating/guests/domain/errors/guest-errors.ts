import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/*
 * Lus par un CLIENT sur le site, pas par l'équipe : aucun ne parle de plan, de
 * réglage ou de tarif.
 */

export class OnlineChangesClosedError extends BusinessError {
  constructor() {
    super(
      "seating.online.closed",
      "Les changements en ligne sont terminés pour cette soirée. Pour une demande, écrivez à l'organisateur.",
    );
  }
}

/** Pas de plan, billet annulé, ou billet sans repas à table : la même réponse. */
export class NoTableForBookingError extends ResourceNotFoundError {
  constructor() {
    super("seating.online.no_table", "Il n'y a pas de table à préparer pour ce billet.");
  }
}

export class OnlineAnswersClosedError extends BusinessError {
  constructor() {
    super(
      "seating.online.answers_closed",
      "Les allergies ne se déclarent pas en ligne pour le moment : dites-les à l'organisateur.",
    );
  }
}

export class NoMealToPrepareError extends BusinessError {
  constructor() {
    super(
      "seating.online.no_meal",
      "Aucun repas n'est servi à cette soirée : il n'y a pas d'allergie à déclarer.",
    );
  }
}

export class ConsentTextChangedError extends BusinessError {
  constructor() {
    super(
      "seating.online.consent_outdated",
      "Le texte d'accord a changé : rechargez la page, lisez-le, puis répondez de nouveau.",
    );
  }
}
