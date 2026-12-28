import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/** Le report se fait vente fermée : une place prise pendant le geste naîtrait sur l'ancienne date. */
export class RescheduleNeedsClosedSaleError extends BusinessError {
  constructor(title: string) {
    super(
      "folie_event.session.reschedule_sale_open",
      `La vente de « ${title} » est ouverte : suspendez-la avant de reporter une séance, puis reprenez-la une fois la nouvelle date posée.`,
    );
  }
}

/** Une séance commencée a eu lieu, au moins en partie : elle ne se reporte plus. */
export class SessionAlreadyStartedError extends BusinessError {
  constructor(session: string) {
    super(
      "folie_event.session.reschedule_started",
      `La séance du ${session} a commencé : elle ne se reporte plus. Annulez les billets ou remboursez-les.`,
    );
  }
}

/** La nouvelle date est déjà passée : personne ne pourrait y venir. */
export class RescheduleInThePastError extends DomainError {
  constructor(session: string) {
    super(
      "folie_event.session.reschedule_in_past",
      `La nouvelle date (${session}) est déjà passée : choisissez une date à venir.`,
    );
  }
}

/**
 * Le lieu est celui de l'événement : il ne change au report que si la séance
 * reportée est la seule de l'événement.
 */
export class VenueSharedBySessionsError extends BusinessError {
  constructor(title: string, others: number) {
    super(
      "folie_event.session.reschedule_venue_shared",
      `« ${title} » a ${String(others)} autre(s) séance(s) au même lieu : le lieu ne change pas pour une seule. Reportez sans changer de lieu, ou faites un événement à part pour le nouveau lieu.`,
    );
  }
}
