import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import type { LedgerAccount } from "../entities/ledger-code-register.js";
import { ACCOUNTING_FACTS } from "./accounting-facts.js";

/** Le code comptable d'un client est validé, et ne changera plus. Sujet : le client. */
export class LedgerCodeAssignedEvent implements JournaledEvent {
  constructor(
    readonly account: LedgerAccount,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.payerLedgerCodeAssigned,
      subjectType: "company",
      subjectId: this.account.payerCompanyId,
      occurredAt: this.at,
      payload: { subjectLabel: this.account.legalName, code: this.account.code },
    };
  }
}
