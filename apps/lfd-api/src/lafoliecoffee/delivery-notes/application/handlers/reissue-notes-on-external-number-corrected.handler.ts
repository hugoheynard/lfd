import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../platform/outbox/durable-handler.js";
import {
  ORDER_EXTERNAL_NUMBER_CORRECTED,
  OrderExternalNumberCorrectedEvent,
} from "../../../orders/domain/events/order-external-number-corrected.event.js";
import { OrdersToReconcileDeliveryNotes } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import { DeliveryNoteRepository } from "../../domain/ports/delivery-note.repository.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const REISSUE_NOTES_ON_EXTERNAL_NUMBER_CORRECTED =
  "b2b.delivery-notes.reissue-on-external-number-corrected";

/**
 * Abonné du bon de livraison : `order.external_number_corrected` → **une
 * version neuve de chaque bon vivant de la commande** (plan
 * `plan-numero-de-commande-externe.md`, X15). Le bon lit la référence sur sa
 * commande : sans version neuve, son dernier exemplaire figé dirait encore
 * l'ancienne. Chaque bon monte d'une version par l'agrégat, puis le dépôt la
 * fige sous la cause `external_number_corrected` — composée APRÈS la
 * correction, elle porte la référence corrigée.
 *
 * Sous le verrou de la commande, comme tout écrivain du bon (commande, puis
 * bon). Un bon annulé ne part plus : il n'est pas réédité. Une commande sans
 * bon n'a rien à rééditer — son bon naîtra avec la bonne référence. Durable,
 * dans l'unité de travail du reçu : une correction, une version par bon.
 */
@Injectable()
@DurableHandler({
  type: ORDER_EXTERNAL_NUMBER_CORRECTED,
  subscriber: REISSUE_NOTES_ON_EXTERNAL_NUMBER_CORRECTED,
})
export class ReissueNotesOnExternalNumberCorrected implements DurableSubscriber {
  constructor(
    private readonly orders: OrdersToReconcileDeliveryNotes,
    private readonly notes: DeliveryNoteRepository,
  ) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const event = OrderExternalNumberCorrectedEvent.fromPayload(delivery.payload);
    if ((await this.orders.lockProgressOf(event.orderId)) === null) {
      return;
    }
    const notes = await this.notes.loadForOrders([event.orderId]);
    for (const note of notes.filter((candidate) => candidate.isLive)) {
      note.reissueForCorrectedExternalNumber();
      await this.notes.save(note);
    }
  }
}
