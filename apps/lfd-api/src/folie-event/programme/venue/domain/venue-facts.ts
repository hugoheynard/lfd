import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Des valeurs écrites : elles gardent leur nom. */
export const VENUE_FACTS = {
  declared: "folie_event_venue.declared",
  detailsChanged: "folie_event_venue.details_changed",
  archived: "folie_event_venue.archived",
  restored: "folie_event_venue.restored",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const VENUE_SUBJECT = "folie_event_venue";
