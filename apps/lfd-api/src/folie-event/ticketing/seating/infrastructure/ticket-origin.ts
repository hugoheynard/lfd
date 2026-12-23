import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import type { SeatableTicket } from "../domain/session-bookings.js";

export interface OriginColumns {
  readonly purchaseId: string | null;
  readonly registrationId: string | null;
  readonly offerId: string | null;
  readonly reissuedOfferId: string | null;
}

/** Une origine et une seule (`ticket_issued_by`, en SQL). */
export function originOf(row: OriginColumns): SeatableTicket["origin"] {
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
