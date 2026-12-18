import {
  BusinessError,
  DomainError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/** La séance n'a plus assez de places : rien n'est pris, ni à la séance ni aux tarifs. */
export class SessionFullError extends BusinessError {
  constructor() {
    super(
      "folie_event.seats.session_full",
      "Il ne reste plus assez de places pour cette séance : choisissez moins de places, ou une autre séance.",
    );
  }
}

/** Le quota d'un tarif est atteint : rien n'est pris, la séance non plus. */
export class TicketTypeSoldOutError extends BusinessError {
  constructor(readonly ticketTypeId: string) {
    super(
      "folie_event.seats.ticket_type_sold_out",
      "Il ne reste plus assez de places à ce tarif : choisissez-en moins, ou un autre tarif.",
    );
  }
}

/** Une demande de places mal formée : c'est l'appelant qui se trompe, pas la jauge. */
export class InvalidSeatClaimError extends DomainError {
  constructor(reason: string) {
    super("folie_event.seats.claim_invalid", reason);
  }
}

/**
 * Rendre plus de places qu'il n'en a été pris. Un billet ne rend sa place
 * qu'une fois (`plan-e2.md`, § 5.1) : arriver ici est un défaut du code.
 */
export class SeatsOverReturnedError extends TechnicalError {
  constructor() {
    super(
      "folie_event.seats.over_returned",
      "Des places ont été rendues alors qu'elles n'avaient pas été prises : rien n'a été écrit. Signalez-le à l'équipe technique avec l'heure de l'opération.",
    );
  }
}
