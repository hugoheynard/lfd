import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ResaleRefunds } from "./resale-refunds.js";
import { FOLIE_EVENT_RESALE_SOLD, soldListingIdOf } from "./resale-sold-fact.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const REFUND_SOLD_LISTING = "folie-event.refund-sold-listing";

/**
 * **Chaque billet revendu rembourse son vendeur** (`plan-e6.md`, § 6.5) —
 * l'abonné durable du fait `folie_event_resale.sold`, dans l'unité de travail de
 * son reçu, jamais celle de l'acheteur. Un refus de `payment` ou de la facture
 * défait tout, et le relais réessaie : dix fois, de trente secondes à six heures
 * (`retry-policy.ts`, lu le 2026-12-23). D'ici là et après, « À rembourser »
 * montre le vendeur, avec « Relancer ».
 */
@Injectable()
@DurableHandler({ type: FOLIE_EVENT_RESALE_SOLD, subscriber: REFUND_SOLD_LISTING })
export class RefundSoldListing implements DurableSubscriber {
  constructor(
    private readonly refunds: ResaleRefunds,
    private readonly clock: Clock,
  ) {}

  handle(delivery: DurableDelivery): Promise<void> {
    return this.refunds.refund(soldListingIdOf(delivery.payload), this.clock.now());
  }
}
