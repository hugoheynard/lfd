import { AuthorizationError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Commander pour un événement engage l'événement : saisir une commande ne suffit pas. */
export class EventOrderNotPermittedError extends AuthorizationError {
  constructor() {
    super(
      "orders.event.forbidden",
      "Vous n'avez pas le droit de commander pour un événement. Demandez à un administrateur le droit de modifier les « Événements ».",
    );
  }
}

/** L'offre primerait à la lecture, et le bon de livraison porterait des prix. */
export class BilledOutsideOrderOfferedError extends DomainError {
  constructor() {
    super(
      "orders.billed_outside.offered",
      "Une commande facturée hors de l'application ne peut pas être offerte aussi : choisissez l'un ou l'autre.",
    );
  }
}
