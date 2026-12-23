import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { PartyRequest } from "../entities/party-request.js";

/** Les demandes, en lecture ; celles qui n'ont plus d'objet comprises, l'appelant les écarte. */
export abstract class PartyRequestReader {
  /** Celles qui attendent, la plus ancienne d'abord. */
  abstract pending(subject: SeatingRef): Promise<readonly PartyRequest[]>;

  /** La dernière de cette réservation, tranchée ou non. */
  abstract latestOf(subject: SeatingRef, bookingRef: string): Promise<PartyRequest | null>;
}
