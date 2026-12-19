import {
  NewCapacityBelowTicketsError,
  PaymentsInFlightError,
  TicketsAlreadyEnteredError,
} from "./reschedule-errors.js";

/** Ce que la billetterie voit de l'ancienne séance, sous le verrou exclusif de l'événement. */
export interface SessionAtReschedule {
  /** Les gardes `held` et `paying` : des places qui peuvent encore devenir des billets. */
  readonly liveHolds: number;
  readonly validTickets: number;
  readonly usedTickets: number;
}

/**
 * **Peut-on réémettre les billets de cette séance ?** (`plan-e5.md`, § 6.3 et
 * § 12.5) Aucun paiement en cours, aucun billet entré, et la nouvelle jauge
 * tient les places prises — billets valides ET entrés.
 *
 * @throws {PaymentsInFlightError} une garde peut encore devenir des billets.
 * @throws {TicketsAlreadyEnteredError} un billet est entré.
 * @throws {NewCapacityBelowTicketsError} la nouvelle jauge est trop petite.
 */
export function assertReissuable(seen: SessionAtReschedule, newCapacity: number): void {
  if (seen.liveHolds > 0) {
    throw new PaymentsInFlightError();
  }
  if (seen.usedTickets > 0) {
    throw new TicketsAlreadyEnteredError(seen.usedTickets);
  }
  const taken = seen.validTickets + seen.usedTickets;
  if (newCapacity < taken) {
    throw new NewCapacityBelowTicketsError(newCapacity, taken);
  }
}
