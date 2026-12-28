import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { PartyRequest } from "../entities/party-request.js";

/** Le port d'écriture des demandes, sous le verrou du plan. */
export abstract class PartyRequestRepository {
  abstract load(subject: SeatingRef, id: string): Promise<PartyRequest | null>;

  /** La seule qui attend pour cette réservation, même sans objet. */
  abstract pendingOf(subject: SeatingRef, bookingRef: string): Promise<PartyRequest | null>;

  abstract save(request: PartyRequest, ticket: WriteTicket): Promise<void>;
}
