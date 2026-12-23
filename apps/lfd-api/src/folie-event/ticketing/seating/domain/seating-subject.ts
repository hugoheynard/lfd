import type { SeatingRef } from "../../../../seating/channels/subjects/index.js";

/** Une valeur écrite dans les plans : elle ne se renomme pas. */
export const SESSION_SUBJECT_TYPE = "folie_event_session";

export function seatingSubjectOf(sessionId: string): SeatingRef {
  return { type: SESSION_SUBJECT_TYPE, id: sessionId };
}
