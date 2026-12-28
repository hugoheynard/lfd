import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

export class InvalidMessageError extends DomainError {
  constructor(reason: string) {
    super("folie_event.message.invalid", reason);
  }
}

/** L'événement ou la séance n'est pas là, ou à une société que la personne ne gère pas. */
export class MessageTargetNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.message.target_not_found",
      "Cette séance n'existe pas, ou elle appartient à une société que vous ne gérez pas : rechargez la page de l'événement.",
    );
  }
}

/** Annulée, une soirée a déjà prévenu ses inscrits par son propre e-mail. */
export class MessageEventClosedError extends BusinessError {
  constructor(title: string) {
    super(
      "folie_event.message.event_closed",
      `« ${title} » n'est pas en ligne : on n'écrit qu'aux inscrits d'une soirée publiée ou suspendue. Annulée, ses inscrits ont déjà été prévenus.`,
    );
  }
}

export class NobodyToWriteToError extends BusinessError {
  constructor() {
    super(
      "folie_event.message.nobody",
      "Personne ne tient de billet pour cette séance : il n'y a personne à qui écrire.",
    );
  }
}

/** L'essai part à l'adresse de sa fiche, et sa fiche n'en donne pas. */
export class NoTestAddressError extends BusinessError {
  constructor() {
    super(
      "folie_event.message.no_test_address",
      "Votre fiche de l'équipe n'a pas d'adresse e-mail : l'essai ne sait pas où partir. Complétez-la dans les réglages.",
    );
  }
}
