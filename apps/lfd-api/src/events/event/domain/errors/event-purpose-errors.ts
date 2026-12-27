import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

export class EventCustomerForInternalError extends BusinessError {
  constructor(readonly customerName: string) {
    super(
      "events.kind.customer_for_internal",
      `Cet événement est interne, et « ${customerName} » n'est pas une de nos maisons : choisissez ` +
        "une maison, ou passez l'événement « Pour un client » à l'étape 1.",
    );
  }
}

export class EventHouseForCustomerError extends BusinessError {
  constructor(readonly customerName: string) {
    super(
      "events.kind.house_for_customer",
      `« ${customerName} » est une de nos maisons, et cet événement est pour un client : choisissez ` +
        "un autre client, ou passez l'événement en « Interne » à l'étape 1.",
    );
  }
}

/** Un devis rattaché engage l'événement : il se détache d'abord. */
export class EventQuoteLinkedError extends BusinessError {
  constructor(readonly gesture: string) {
    super(
      "events.quote.linked",
      `Un devis est rattaché à cet événement : détachez-le à l'étape « Devis et facturation » avant de ${gesture}.`,
    );
  }
}

export class EventInternalQuoteError extends BusinessError {
  constructor() {
    super(
      "events.quote.internal",
      "Un événement interne ne se facture pas : il n'a pas de devis. Passez-le « Pour un client » " +
        "à l'étape 1 s'il doit être facturé.",
    );
  }
}

export class EventQuoteWithoutCustomerError extends BusinessError {
  constructor() {
    super(
      "events.quote.customer_missing",
      "Enregistrez le client de l'événement avant de lui rattacher un devis.",
    );
  }
}

export class EventQuoteBuyerMismatchError extends BusinessError {
  constructor(
    readonly quoteNumber: string,
    readonly customerName: string,
  ) {
    super(
      "events.quote.other_buyer",
      `Le devis ${quoteNumber} n'est pas au nom de « ${customerName} » : choisissez un devis de ce ` +
        "client, ou créez-en un depuis l'événement.",
    );
  }
}

/** Un devis ne couvre qu'un événement. */
export class EventQuoteTakenError extends BusinessError {
  constructor(
    readonly quoteNumber: string,
    readonly eventName: string,
  ) {
    super(
      "events.quote.taken",
      `Le devis ${quoteNumber} est déjà rattaché à l'événement « ${eventName} » : dupliquez-le, ou ` +
        "détachez-le de l'autre événement.",
    );
  }
}

export class EventQuoteNotFoundError extends ResourceNotFoundError {
  constructor(readonly quoteId: string) {
    super(
      "events.quote.not_found",
      "Ce devis est introuvable : rechargez la page et choisissez-en un autre.",
    );
  }
}
