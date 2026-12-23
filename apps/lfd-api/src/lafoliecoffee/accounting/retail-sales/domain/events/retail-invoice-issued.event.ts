import type { JournalFact, JournaledEvent } from "../../../../../platform/journal/journal-fact.js";

/**
 * **Une facture est établie pour un particulier, à sa demande.** Le bloc
 * `invoicing` pose déjà `invoice.issued` ; ce fait dit de quelle commande, et que
 * quelqu'un l'a demandée. Sujet : la commande. 🔴 Aucun nom de client.
 */
export class RetailInvoiceIssuedEvent implements JournaledEvent {
  constructor(
    readonly order: { readonly id: string; readonly number: string },
    readonly invoice: { readonly id: string; readonly number: string },
    readonly totalCents: number,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "order.retail_invoice_issued",
      subjectType: "order",
      subjectId: this.order.id,
      occurredAt: this.at,
      payload: {
        subjectLabel: this.order.number,
        invoice: { id: this.invoice.id, name: this.invoice.number },
        totalCents: this.totalCents,
      },
    };
  }
}
