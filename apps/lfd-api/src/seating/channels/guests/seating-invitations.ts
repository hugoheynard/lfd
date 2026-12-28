import type { SeatingVisit } from "./seating-visit.js";

export interface PartyJoined {
  /** `pending` : une des deux tablées est placée ou verrouillée, l'équipe décide. */
  readonly outcome: "joined" | "pending";
  /** Combien ils sont en tout, sans un nom ; `null` : seul. */
  readonly partySize: number | null;
}

/** **Être assis avec des amis** : le code d'une réservation, et y répondre. */
export abstract class SeatingInvitations {
  /**
   * Le code de cette réservation, créé à la première demande, le même ensuite.
   *
   * @throws {NoTableForBookingError}
   * @throws {OnlineChangesClosedError}
   */
  abstract codeFor(visit: SeatingVisit, bookingRef: string): Promise<string>;

  /**
   * @param typed le code tel que le client l'a tapé.
   * @throws {UnknownPartyCodeError} inconnu, ou d'un autre sujet : la même réponse.
   * @throws {NoTableForBookingError}
   * @throws {OnlineChangesClosedError}
   */
  abstract join(visit: SeatingVisit, bookingRef: string, typed: string): Promise<PartyJoined>;
}
