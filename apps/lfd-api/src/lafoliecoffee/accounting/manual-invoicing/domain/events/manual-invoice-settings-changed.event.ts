import type { JournalFact, JournaledEvent } from "../../../../../platform/journal/journal-fact.js";
import type { ManualInvoiceSettings } from "../value-objects/manual-invoice-settings.js";

/**
 * **Les réglages de la facture libre d'une société sont changés**
 * (`plan-facture-libre.md`, § 2.6 ter) : les défauts de la saisie après le
 * geste. Une facture émise garde son échéance. Sujet : la société émettrice.
 */
export class ManualInvoiceSettingsChangedEvent implements JournaledEvent {
  constructor(
    readonly settings: ManualInvoiceSettings,
    readonly entityName: string,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    const { settings } = this;
    return {
      type: "legal_entity.manual_invoice_settings_changed",
      subjectType: "legal_entity",
      subjectId: settings.legalEntityId,
      occurredAt: this.at,
      payload: {
        subjectLabel: this.entityName,
        paymentDueDays: settings.paymentDueDays,
        defaultPaymentChoice: settings.defaultPaymentChoice,
        quoteValidityDays: settings.quoteValidityDays,
        sundryCustomersLedgerCode: settings.sundryCustomersLedgerCode,
        noticeSending: settings.noticeSending,
        directDebitOpen: settings.directDebitOpen,
      },
    };
  }
}
