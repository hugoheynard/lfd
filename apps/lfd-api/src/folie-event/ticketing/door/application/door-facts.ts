import type { GuestFact } from "../../shared/application/guest-desk.js";
import type { DoorAccess } from "../domain/door-access.js";

export const DOOR_ACCESS_ISSUED = "folie_event_door_access.issued";
export const DOOR_ACCESS_REVOKED = "folie_event_door_access.revoked";

/** Qui, quelle séance, quel nom de porte — jamais le code ni le secret (`plan-e3.md`, § 8). */
export function doorAccessFact(
  type: typeof DOOR_ACCESS_ISSUED | typeof DOOR_ACCESS_REVOKED,
  access: DoorAccess,
  eventTitle: string | null,
): GuestFact {
  const { id, label, legalEntityId, eventId, sessionId } = access.snapshot();
  return {
    type,
    subjectType: "folie_event_door_access",
    subjectId: id,
    subjectLabel: label,
    legalEntityId,
    details: { eventId, sessionId, eventTitle },
  };
}
