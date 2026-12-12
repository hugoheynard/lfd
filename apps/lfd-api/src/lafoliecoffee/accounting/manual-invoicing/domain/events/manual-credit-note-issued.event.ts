import type { JournalFact, JournaledEvent } from "../../../../../platform/journal/journal-fact.js";

/** Ce que le journal retient de l'avoir d'une facture libre. */
export interface ManualCreditNoteIssuedFacts {
  readonly creditNoteId: string;
  readonly number: string;
  readonly invoice: { readonly id: string; readonly number: string };
  readonly buyerName: string;
  /** `total` : tout ce qui restait ; `partial` : un montant saisi. */
  readonly scope: "total" | "partial";
  readonly reason: string;
  readonly totalCents: number;
}

/**
 * **L'avoir d'une facture libre est émis par le staff**
 * (`plan-facture-libre.md`, § 2.6 bis). Le bloc `invoicing` pose déjà
 * `invoice.credit_note_issued` ; ce fait-ci dit ce que seule l'application
 * sait — qu'il a été demandé à la main, total ou partiel, et pourquoi.
 * Sujet : l'avoir.
 */
export class ManualCreditNoteIssuedEvent implements JournaledEvent {
  constructor(
    readonly facts: ManualCreditNoteIssuedFacts,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    const { facts } = this;
    return {
      type: "invoice.manual_credit_note_issued",
      subjectType: "invoice",
      subjectId: facts.creditNoteId,
      occurredAt: this.at,
      payload: {
        subjectLabel: facts.number,
        invoice: { id: facts.invoice.id, name: facts.invoice.number },
        buyerName: facts.buyerName,
        scope: facts.scope,
        reason: facts.reason,
        totalCents: facts.totalCents,
      },
    };
  }
}
