import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Des valeurs écrites : elles gardent leur nom. */
export const LEGAL_FACTS = {
  written: "folie_event_legal_text.written",
  published: "folie_event_legal_text.published",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const LEGAL_SUBJECT = "folie_event_legal_text";
