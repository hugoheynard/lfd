import { Injectable } from "@nestjs/common";

import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/** Nom STABLE du fait durable — une valeur écrite dans la boîte d'envoi. */
export const FOLIE_EVENT_PURCHASE_PAID = "folie_event_purchase.paid";

/** Un fait illisible : rien n'est facturé, le message reste dans la boîte d'envoi. */
export class PurchasePaidPayloadError extends TechnicalError {
  constructor() {
    super(
      "folie_event.purchase.paid_payload_invalid",
      "Le fait « commande payée » est illisible (commande manquante) : aucune facture n'a été demandée. Corriger l'émetteur puis rejouer le message depuis la carte de santé.",
    );
  }
}

/** La commande dont le fait parle. */
export function paidPurchaseIdOf(payload: Readonly<Record<string, unknown>>): string {
  const purchaseId = payload["purchaseId"];
  if (typeof purchaseId !== "string" || purchaseId.length === 0) {
    throw new PurchasePaidPayloadError();
  }
  return purchaseId;
}

/**
 * **La commande est payée, ses billets émis** (`plan-e5.md`, § 12.5) — écrit
 * dans la boîte d'envoi, dans la transaction de l'encaissement. La facture
 * ne s'émet pas là : un refus de la facture y défairait le paiement. Son
 * abonné la demande après, dans sa propre transaction. Clé :
 * `folie_event_purchase.paid:<purchaseId>`, une commande ne se paie qu'une fois.
 */
@Injectable()
export class PurchasePaidFacts {
  constructor(private readonly durable: DurablePublisher) {}

  announce(purchaseId: string): Promise<void> {
    return this.durable.publish({
      type: FOLIE_EVENT_PURCHASE_PAID,
      key: `${FOLIE_EVENT_PURCHASE_PAID}:${purchaseId}`,
      payload: { purchaseId },
    });
  }
}
