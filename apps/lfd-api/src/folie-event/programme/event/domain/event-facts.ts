import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Des valeurs écrites : elles gardent leur nom. */
export const EVENT_FACTS = {
  drafted: "folie_event_event.drafted",
  detailsChanged: "folie_event_event.details_changed",
  sessionsChanged: "folie_event_event.sessions_changed",
  ticketTypesChanged: "folie_event_event.ticket_types_changed",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const EVENT_SUBJECT = "folie_event_event";
