import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  FOLIE_EVENT_PURCHASE_PAID,
  paidPurchaseIdOf,
} from "../../purchase/application/purchase-paid-fact.js";
import { InvoiceRendering } from "./invoice-rendering.js";
import { PurchaseInvoicing } from "./purchase-invoicing.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const INVOICE_PAID_PURCHASE = "folie-event.invoice-paid-purchase";

/**
 * **Chaque commande payée a sa facture** (`plan-e5.md`, § 12.2 q9 et
 * § 12.5) — l'abonné durable du fait `folie_event_purchase.paid`, dans
 * l'unité de travail de son reçu : jamais celle de `payment`, pour qu'un
 * refus de la facture ne défasse ni l'argent ni les billets.
 *
 * Refusée, la commande entre dans « Factures à reprendre » et le reçu est
 * validé : relivrer le fait ne corrigerait pas la fiche. Une autre panne
 * remonte, et le relais rejoue. Un fait relivré après l'émission ne refait
 * rien (une facture par commande). Le PDF se rend après la validation.
 *
 * Aucun e-mail : la facture se télécharge par le lien « mes billets »
 * (aucun e-mail de la finance sans son interrupteur).
 */
@Injectable()
@DurableHandler({ type: FOLIE_EVENT_PURCHASE_PAID, subscriber: INVOICE_PAID_PURCHASE })
export class InvoicePaidPurchase implements DurableSubscriber {
  constructor(
    private readonly invoicing: PurchaseInvoicing,
    private readonly rendering: InvoiceRendering,
    private readonly clock: Clock,
  ) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const purchaseId = paidPurchaseIdOf(delivery.payload);
    const outcome = await this.invoicing.invoice(purchaseId, this.clock.now());
    if (outcome.kind === "issued") {
      this.rendering.afterCommitOf(outcome.invoiceId);
    }
  }
}
