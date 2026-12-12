import type { InvoiceBuyerKind } from "../../../../../invoicing/channels/body/index.js";
import type { JournalFact, JournaledEvent } from "../../../../../platform/journal/journal-fact.js";

/** Le moyen choisi pour une facture libre, tel que le journal le dit. */
export type ManualInvoiceSettlement = "transfer" | "on_account" | "offered";

/** Ce que le journal retient d'une facture libre émise. */
export interface ManualInvoiceIssuedFacts {
  readonly invoiceId: string;
  readonly number: string;
  readonly legalEntity: { readonly id: string; readonly name: string };
  readonly buyerName: string;
  readonly buyerKind: InvoiceBuyerKind;
  readonly activityName: string;
  readonly settlement: ManualInvoiceSettlement;
  readonly totalCents: number;
}

/**
 * **Une facture libre est émise par le staff** (`plan-facture-libre.md`,
 * § 2.7). Le bloc `invoicing` pose déjà `invoice.issued` ; ce fait-ci dit ce
 * que seule l'application sait — que la pièce a été saisie à la main, pour
 * quelle activité, à quel acheteur et par quel moyen. Sujet : la facture.
 */
export class ManualInvoiceIssuedEvent implements JournaledEvent {
  constructor(
    readonly facts: ManualInvoiceIssuedFacts,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    const { facts } = this;
    return {
      type: "invoice.manually_issued",
      subjectType: "invoice",
      subjectId: facts.invoiceId,
      occurredAt: this.at,
      payload: {
        subjectLabel: facts.number,
        legalEntity: facts.legalEntity,
        buyerName: facts.buyerName,
        buyerKind: facts.buyerKind,
        activityName: facts.activityName,
        settlement: facts.settlement,
        totalCents: facts.totalCents,
      },
    };
  }
}
