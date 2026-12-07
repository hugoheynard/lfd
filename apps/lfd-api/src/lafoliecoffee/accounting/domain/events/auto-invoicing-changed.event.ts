import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import { ACCOUNTING_FACTS } from "./accounting-facts.js";
import type { LegalEntitySubject } from "./legal-entity.events.js";

/**
 * L'émission automatique des factures est allumée, ou éteinte. Un fait à
 * chaque bascule réelle : c'est le geste qui fait partir des factures et
 * leurs e-mails sans clic, et « qui l'a allumée, et depuis quand » doit se
 * lire seul. Allumé, il porte l'instant d'allumage — celui qui borne ce que le
 * passage tente.
 */
export class AutoInvoicingChangedEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    /** L'instant d'allumage ; `null` : éteinte. */
    readonly since: Date | null,
  ) {}

  journalFact(): JournalFact {
    const subject = { subjectType: "legal_entity", subjectId: this.entity.id, occurredAt: this.at };
    if (this.since === null) {
      return {
        type: ACCOUNTING_FACTS.autoInvoicingDisabled,
        ...subject,
        payload: { subjectLabel: this.entity.name },
      };
    }
    return {
      type: ACCOUNTING_FACTS.autoInvoicingEnabled,
      ...subject,
      payload: { subjectLabel: this.entity.name, since: this.since.toISOString() },
    };
  }
}
