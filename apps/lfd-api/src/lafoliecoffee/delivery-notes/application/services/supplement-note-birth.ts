import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { OrderBillingRepository } from "../../../orders/domain/ports/order-billing.repository.js";
import { OrderProgressForDeliveryNote } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import { SupplementDeliveryNote } from "../../../orders/supplement/domain/ports/supplement-delivery-note.js";
import {
  SupplementBillingNotSettledError,
  SupplementNoteNotBornError,
} from "../../domain/errors/supplement-note-errors.js";
import { DeliveryNoteAligner } from "./delivery-note-aligner.js";
import { OrderBillingCloser } from "./order-billing-closer.js";

/**
 * **Le bon d'un complément naît remis, puis son solde se pose** — l'adaptateur
 * de {@link SupplementDeliveryNote} (`plan-pointage-avant-facture.md`, § 35,
 * § 4, et § 36). Le chemin d'un bon « né hors plan » de la remise ordinaire
 * (`DeliveryNoteFollower.handOver`), en STRICT, comme `followDecision` : un
 * refus du domaine remonte, et un bon qui n'est pas CRÉÉ — déjà là, ou rien
 * d'écrit — lève. Puis le solde (`closeLocked`), relu : un complément ne
 * reste jamais remis sans solde.
 *
 * Dans l'unité de travail du complément, la commande déjà marquée remise sous
 * le verrou de son origine.
 */
@Injectable()
export class SupplementNoteBirth extends SupplementDeliveryNote {
  constructor(
    private readonly orders: OrderProgressForDeliveryNote,
    private readonly aligner: DeliveryNoteAligner,
    private readonly billing: OrderBillingCloser,
    private readonly billings: OrderBillingRepository,
    private readonly clock: Clock,
  ) {
    super();
  }

  async handOverBorn(orderId: string): Promise<void> {
    const order = await this.orders.progressOf(orderId);
    if (order === null) {
      throw new SupplementNoteNotBornError(orderId, "commande introuvable");
    }
    const outcome = await this.aligner.align(order, this.clock.now(), true);
    if (outcome.change !== "created") {
      throw new SupplementNoteNotBornError(order.orderNumber, outcome.change);
    }
    await this.billing.closeLocked(orderId);
    const [billing] = await this.billings.load([orderId]);
    if (billing === undefined || billing.toSnapshot().billable === null) {
      throw new SupplementBillingNotSettledError(orderId);
    }
  }
}
