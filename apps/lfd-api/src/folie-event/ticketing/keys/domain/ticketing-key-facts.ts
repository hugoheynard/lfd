import type { JournalFact } from "../../../../platform/journal/journal-fact.js";
import { keyMark, type TicketingKey, type TicketingKeyPurpose } from "./ticketing-key.js";

const TICKETING_KEY_SUBJECT = "folie_event_ticketing_key";

/** Une clé neuve : quand elle signera. Jamais son contenu, ni sa partie publique. */
export function keyRotated(purpose: TicketingKeyPurpose, key: TicketingKey): JournalFact {
  return {
    type: "folie_event_ticketing_key.rotated",
    subjectType: TICKETING_KEY_SUBJECT,
    subjectId: key.id,
    payload: {
      subjectLabel: keyMark(key.id),
      purpose,
      signsFrom: key.signsFrom.toISOString(),
    },
  };
}

/** @param replaced il ne restait aucune clé utilisable : une neuve signe aussitôt. */
export function keyWithdrawn(
  purpose: TicketingKeyPurpose,
  id: string,
  replaced: boolean,
): JournalFact {
  return {
    type: "folie_event_ticketing_key.withdrawn",
    subjectType: TICKETING_KEY_SUBJECT,
    subjectId: id,
    payload: { subjectLabel: keyMark(id), purpose, replaced },
  };
}
