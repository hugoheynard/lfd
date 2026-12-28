import { Injectable } from "@nestjs/common";

import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/** Nom STABLE du fait durable — une valeur écrite dans la boîte d'envoi. */
export const FOLIE_EVENT_RESALE_SOLD = "folie_event_resale.sold";

/** Un fait illisible : le vendeur n'est pas remboursé, « À rembourser » le montre. */
export class ResaleSoldPayloadError extends TechnicalError {
  constructor() {
    super(
      "folie_event.resale.sold_payload_invalid",
      "Le fait « billet revendu » est illisible (annonce manquante) : le vendeur n'est pas remboursé. Relancez son remboursement depuis « À rembourser ».",
    );
  }
}

/** L'annonce dont le fait parle. */
export function soldListingIdOf(payload: Readonly<Record<string, unknown>>): string {
  const listingId = payload["listingId"];
  if (typeof listingId !== "string" || listingId.length === 0) {
    throw new ResaleSoldPayloadError();
  }
  return listingId;
}

/**
 * **Un billet en revente est vendu** (`plan-e6.md`, § 6.4) — écrit dans la boîte
 * d'envoi, dans la transaction de l'encaissement de l'acheteur. Le vendeur n'y
 * est pas remboursé : elle tient la commande de l'acheteur, et prendre celle du
 * vendeur bloquerait deux ventes croisées. Clé : une annonce ne se vend qu'une fois.
 */
@Injectable()
export class ResaleSoldFacts {
  constructor(private readonly durable: DurablePublisher) {}

  announce(listingId: string): Promise<void> {
    return this.durable.publish({
      type: FOLIE_EVENT_RESALE_SOLD,
      key: `${FOLIE_EVENT_RESALE_SOLD}:${listingId}`,
      payload: { listingId },
    });
  }
}
