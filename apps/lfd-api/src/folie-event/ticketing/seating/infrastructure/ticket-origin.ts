import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import type { SeatableTicket } from "../domain/session-bookings.js";

export interface OriginColumns {
  /** Le don qui l'a émis ; il garde aussi l'origine du billet donné. */
  readonly transferId: string | null;
  readonly purchaseId: string | null;
  readonly registrationId: string | null;
  readonly offerId: string | null;
  readonly reissuedOfferId: string | null;
}

/**
 * La réservation d'un billet : ce qui l'a émis, une origine et une seule
 * (`ticket_issued_by`, en SQL). 🔴 Le don se lit D'ABORD, comme `holderOfTicket` : un
 * billet donné est à qui l'a accepté, et ne se place pas avec la commande du donneur.
 */
export function originOf(row: OriginColumns): SeatableTicket["origin"] {
  if (row.transferId !== null) {
    return { kind: "transfer", id: row.transferId };
  }
  if (row.purchaseId !== null) {
    return { kind: "purchase", id: row.purchaseId };
  }
  if (row.registrationId !== null) {
    return { kind: "registration", id: row.registrationId };
  }
  const offerId = row.offerId ?? row.reissuedOfferId;
  if (offerId === null) {
    throw new CorruptedRecordError("folie_event.ticket.origin");
  }
  return { kind: "offer", id: offerId };
}
