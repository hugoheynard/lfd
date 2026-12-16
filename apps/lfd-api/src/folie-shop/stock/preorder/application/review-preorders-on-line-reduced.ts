import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import { PURCHASING_DURABLE_FACTS } from "../../../purchasing/channels/index.js";
import { OverpromisedPreorders } from "./overpromised-preorders.js";

/** Nom STABLE de l'abonné : la clé de son reçu dans la boîte d'envoi. */
export const REVIEW_PREORDERS_ON_LINE_REDUCED = "folie-shop-stock.review-preorders-on-line-reduced";

/**
 * **Une ligne de commande fournisseur est réduite** (`plan-stock.md`, § 7.2) : l'à venir a pu fondre sous un contingent de
 * précommande. Relit l'état du moment, donc rejoué ou livré en retard il dit vrai.
 */
@Injectable()
@DurableHandler({
  type: PURCHASING_DURABLE_FACTS.orderLineReduced,
  subscriber: REVIEW_PREORDERS_ON_LINE_REDUCED,
})
export class ReviewPreordersOnLineReduced implements DurableSubscriber {
  constructor(private readonly overpromised: OverpromisedPreorders) {}

  async handle({ payload: { sku } }: DurableDelivery): Promise<void> {
    await this.overpromised.review(typeof sku === "string" ? [sku] : undefined);
  }
}
