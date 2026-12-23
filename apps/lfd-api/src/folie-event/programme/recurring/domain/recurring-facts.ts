import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Des valeurs écrites : elles gardent leur nom. */
export const RECURRING_FACTS = {
  declared: "folie_event_recurring_event.declared",
  changed: "folie_event_recurring_event.changed",
  prepared: "folie_event_recurring_event.prepared",
  spacesChosen: "folie_event_recurring_event.spaces_chosen",
  daySkipped: "folie_event_recurring_event.day_skipped",
  dayResumed: "folie_event_recurring_event.day_resumed",
  dayAdded: "folie_event_recurring_event.day_added",
  dayThemeChosen: "folie_event_recurring_event.day_theme_chosen",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const RECURRING_SUBJECT = "folie_event_recurring_event";
