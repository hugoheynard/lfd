import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Une garde `held` ou `paying` peut encore devenir des billets
 * (`plan-e4.md`, § 5.2) : reporter avant la ferait naître sur l'ancienne date.
 */
export class PaymentsInFlightError extends BusinessError {
  constructor() {
    super(
      "folie_event.reschedule.payments_in_flight",
      "Des paiements sont en cours sur cette séance : fermez la vente et attendez qu'ils aboutissent ou expirent (au plus 30 minutes).",
    );
  }
}

/** Un billet entré dit qui était là : la séance a eu lieu pour lui. */
export class TicketsAlreadyEnteredError extends BusinessError {
  constructor(entered: number) {
    super(
      "folie_event.reschedule.tickets_entered",
      `${String(entered)} billet(s) de cette séance sont déjà entrés à la porte : elle ne se reporte plus. Annulez ou remboursez les billets à la place.`,
    );
  }
}

/** La nouvelle jauge ne tient pas les places prises (`plan-e5.md`, § 12.2 q7 et § 12.5). */
export class NewCapacityBelowTicketsError extends BusinessError {
  constructor(capacity: number, taken: number) {
    super(
      "folie_event.reschedule.capacity_below_tickets",
      `La nouvelle salle a ${String(capacity)} places pour ${String(taken)} billets vendus : agrandissez la jauge ou remboursez d'abord.`,
    );
  }
}
