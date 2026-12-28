import { STRICT_JOURNAL_FACTS } from "../../../platform/journal/__tests__/strict-journal-facts.js";
import { SeatingJournal, type SeatingJournalEntry } from "../seating-journal.js";

/** Journal de test : il garde ce qu'on lui donne, et le confronte au catalogue des faits. */
export class RecordingSeatingJournal extends SeatingJournal {
  readonly entries: SeatingJournalEntry[] = [];

  record(entry: SeatingJournalEntry): Promise<void> {
    STRICT_JOURNAL_FACTS.verify(entry.type, entry.payload);
    this.entries.push(entry);
    return Promise.resolve();
  }

  types(): string[] {
    return this.entries.map((entry) => entry.type);
  }
}
