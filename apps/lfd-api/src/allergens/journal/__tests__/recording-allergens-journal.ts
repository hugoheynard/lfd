import { STRICT_JOURNAL_FACTS } from "../../../platform/journal/__tests__/strict-journal-facts.js";
import { AllergensJournal, type AllergensJournalEntry } from "../allergens-journal.js";

/** Journal de test : il garde ce qu'on lui donne, et le confronte au catalogue des faits. */
export class RecordingAllergensJournal extends AllergensJournal {
  readonly entries: AllergensJournalEntry[] = [];

  record(entry: AllergensJournalEntry): Promise<void> {
    STRICT_JOURNAL_FACTS.verify(entry.type, entry.payload);
    this.entries.push(entry);
    return Promise.resolve();
  }

  /** Les types journalisés, dans l'ordre. */
  types(): string[] {
    return this.entries.map((entry) => entry.type);
  }
}
