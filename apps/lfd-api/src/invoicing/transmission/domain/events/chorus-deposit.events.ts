import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import type { ChorusDepositEntry, ChorusInvoiceFacts } from "../entities/chorus-deposit.js";
import { CHORUS_DEPOSIT_FACTS } from "./transmission-facts.js";

const INVOICE_SUBJECT = "invoice";

/**
 * Un geste noté du dépôt sur Chorus Pro (plan `plan-clients-publics-chorus.md`,
 * T5′) : déposée, rejetée (avec le motif), mise en paiement. Sujet : la
 * facture ; l'auteur est l'acteur de la requête, posé par le journal.
 */
export class ChorusDepositNotedEvent implements JournaledEvent {
  constructor(
    readonly invoice: ChorusInvoiceFacts,
    readonly entry: ChorusDepositEntry,
  ) {}

  journalFact(): JournalFact {
    return {
      type: CHORUS_DEPOSIT_FACTS[this.entry.kind],
      subjectType: INVOICE_SUBJECT,
      subjectId: this.invoice.invoiceId,
      occurredAt: this.entry.recordedAt,
      payload: {
        subjectLabel: this.invoice.number,
        payer: { id: this.invoice.payerCompanyId, name: this.invoice.payerName },
        occurredOn: this.entry.occurredOn,
        ...(this.entry.reason === null ? {} : { reason: this.entry.reason }),
      },
    };
  }
}
