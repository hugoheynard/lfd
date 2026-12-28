import type { SeatingPartyRequest as RequestRow } from "../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import { PartyRequest, type PartyRequestOutcome } from "../domain/entities/party-request.js";

const OUTCOMES: readonly PartyRequestOutcome[] = ["pending", "accepted", "declined"];

export function toPartyRequest(row: RequestRow): PartyRequest {
  const outcome = OUTCOMES.find((candidate) => candidate === row.outcome);
  if (outcome === undefined) {
    throw new CorruptedRecordError("seating.party_request.outcome");
  }
  const { id, bookingRef, targetBookingRef, requestedAt, decidedAt } = row;
  return PartyRequest.rehydrate({
    id,
    subject: { type: row.subjectType, id: row.subjectId },
    bookingRef,
    targetBookingRef,
    requestedAt,
    outcome,
    decidedAt,
  });
}
