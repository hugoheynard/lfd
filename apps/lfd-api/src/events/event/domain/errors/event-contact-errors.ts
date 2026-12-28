import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Le message ne répète jamais la saisie : c'est une donnée personnelle, et il se journalise. */
export class InvalidEventContactError extends DomainError {
  constructor(readonly reason: string) {
    super("events.contact.invalid", `Client sans compte refusé : ${reason}.`);
  }
}

/** Un événement interne est pour une de nos maisons, qui a toujours un compte. */
export class EventContactForInternalError extends BusinessError {
  constructor() {
    super(
      "events.contact.internal",
      "Cet événement est interne : il se fait pour une de nos maisons, pas pour un client sans " +
        "compte. Choisissez une maison, ou passez l'événement « Pour un client » à l'étape 1.",
    );
  }
}

export class EventInternalWithContactError extends BusinessError {
  constructor() {
    super(
      "events.kind.contact_for_internal",
      "Cet événement a un client sans compte : retirez-le avant de passer l'événement en « Interne ».",
    );
  }
}

/** Un client sans compte est facturé hors de l'application : aucun devis ne s'y rattache. */
export class EventQuoteForContactError extends BusinessError {
  constructor() {
    super(
      "events.quote.contact",
      "Cet événement a un client sans compte, facturé hors de l'application : enregistrez un " +
        "client qui a un compte avant de lui rattacher un devis.",
    );
  }
}
