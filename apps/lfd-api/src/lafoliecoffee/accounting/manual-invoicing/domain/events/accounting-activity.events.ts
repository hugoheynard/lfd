import type { JournalFact, JournaledEvent } from "../../../../../platform/journal/journal-fact.js";
import type { DatedProductAccount } from "../entities/accounting-activity.js";

/** Le sujet des faits d'une activité. */
const ACTIVITY_SUBJECT = "accounting_activity";

/**
 * **Une activité est ouverte** (Finance, `plan-facture-libre.md`, § 2.8) :
 * un découpage comptable de plus, sans compte encore.
 */
export class AccountingActivityOpenedEvent implements JournaledEvent {
  constructor(
    readonly activity: { readonly id: string; readonly name: string },
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "accounting_activity.opened",
      subjectType: ACTIVITY_SUBJECT,
      subjectId: this.activity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.activity.name },
    };
  }
}

/**
 * **Une version du compte de produit d'un taux est ajoutée** : elle vaut à
 * partir de sa date d'effet, jamais avant le geste ; les pièces émises
 * avant gardent la version d'alors.
 */
export class ActivityAccountAddedEvent implements JournaledEvent {
  constructor(
    readonly activity: { readonly id: string; readonly name: string },
    readonly version: DatedProductAccount,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "accounting_activity.account_added",
      subjectType: ACTIVITY_SUBJECT,
      subjectId: this.activity.id,
      occurredAt: this.at,
      payload: {
        subjectLabel: this.activity.name,
        ratePercent: this.version.ratePercent,
        account: this.version.account,
        effectiveFrom: this.version.effectiveFrom,
      },
    };
  }
}
