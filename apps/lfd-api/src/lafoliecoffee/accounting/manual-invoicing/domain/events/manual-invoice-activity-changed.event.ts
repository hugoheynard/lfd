import type { JournalFact, JournaledEvent } from "../../../../../platform/journal/journal-fact.js";

interface NamedActivity {
  readonly id: string;
  readonly name: string;
}

/** Le choix comptable d'une facture libre change après son émission. Sujet : la facture. */
export class ManualInvoiceActivityChangedEvent implements JournaledEvent {
  constructor(
    readonly invoice: { readonly id: string; readonly number: string },
    readonly from: NamedActivity,
    readonly to: NamedActivity,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "invoice.manual_activity_changed",
      subjectType: "invoice",
      subjectId: this.invoice.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.invoice.number, from: this.from, to: this.to },
    };
  }
}
