import type { DurableEvent, DurableFact } from "../../../../platform/outbox/durable-event.js";

/** Nom STABLE du fait durable — une valeur écrite, qui ne se renomme pas. */
export const INVOICE_SETTLED_BY_CARD = "invoice.settled_by_card";

/**
 * **Une facture est réglée par un paiement par carte** — écrit dans la boîte
 * d'envoi par `invoicing`, dans la transaction de l'encaissement (plan
 * `plan-facture-payee-par-lien.md`, § 9.3). Aucun abonné aujourd'hui : l'avis
 * à la comptabilité reste celui de `payment`. Clé :
 * `invoice.settled_by_card:<facture>`, une facture n'a qu'un règlement.
 */
export class InvoiceSettledByCardFact implements DurableEvent {
  constructor(
    readonly invoiceId: string,
    readonly cardPaymentId: string,
    readonly amountCents: number,
  ) {}

  durableFact(): DurableFact {
    return {
      type: INVOICE_SETTLED_BY_CARD,
      key: `${INVOICE_SETTLED_BY_CARD}:${this.invoiceId}`,
      payload: {
        invoiceId: this.invoiceId,
        cardPaymentId: this.cardPaymentId,
        amountCents: this.amountCents,
      },
    };
  }
}
