import { Injectable } from "@nestjs/common";

import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import { PURCHASING_DURABLE_FACTS } from "../../../purchasing/channels/index.js";
import { OverpromisedPreorders } from "./overpromised-preorders.js";

/** Nom STABLE de l'abonné : la clé de son reçu dans la boîte d'envoi. */
export const REVIEW_PREORDERS_ON_SHIPMENT_CANCELLED =
  "folie-shop-stock.review-preorders-on-shipment-cancelled";

/**
 * **Un conteneur est annulé** (`plan-stock.md`, § 7.2) : l'à venir a pu fondre sous un contingent de
 * précommande. Relit l'état du moment, donc rejoué ou livré en retard il dit vrai.
 */
@Injectable()
@DurableHandler({
  type: PURCHASING_DURABLE_FACTS.shipmentCancelled,
  subscriber: REVIEW_PREORDERS_ON_SHIPMENT_CANCELLED,
})
export class ReviewPreordersOnShipmentCancelled implements DurableSubscriber {
  constructor(private readonly overpromised: OverpromisedPreorders) {}

  async handle(): Promise<void> {
    await this.overpromised.review();
  }
}
