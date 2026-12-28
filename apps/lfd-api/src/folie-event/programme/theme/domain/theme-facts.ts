import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Des valeurs écrites : elles gardent leur nom. */
export const THEME_FACTS = {
  declared: "folie_event_theme.declared",
  detailsChanged: "folie_event_theme.details_changed",
  archived: "folie_event_theme.archived",
  restored: "folie_event_theme.restored",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const THEME_SUBJECT = "folie_event_theme";
