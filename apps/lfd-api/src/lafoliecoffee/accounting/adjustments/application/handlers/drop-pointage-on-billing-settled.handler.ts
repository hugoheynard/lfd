import { Injectable } from "@nestjs/common";

import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../../platform/outbox/durable-handler.js";
import { Clock } from "../../../../../platform/time/clock.js";
import {
  ORDER_BILLING_SETTLED,
  OrderBillingSettledFact,
} from "../../../../orders/domain/events/order-billing-settled.fact.js";
import { PointageFall } from "../services/pointage-fall.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const DROP_POINTAGE_ON_BILLING_SETTLED = "lfc.accounting.drop-pointage-on-billing-settled";

/** L'écriture du solde qui change ce qui avait été vu : une correction. */
const CORRECTED = "corrected";

/**
 * **Le solde d'une commande est corrigé : son pointage tombe**
 * (`plan-pointage-avant-facture.md`, § 28, « Les sérieux »). Un bon pointé
 * dont le montant facturable change après le pointage n'est plus ce qui a
 * été vu : son pointage vivant se retire (cause `settlement_corrected`), et
 * la facture le retient de nouveau jusqu'au prochain pointage.
 *
 * Seule la correction compte : un solde POSÉ (`closed`) ne peut suivre aucun
 * pointage, puisqu'un bon remis sans solde porte un écart et ne se pointe pas.
 *
 * ⚠️ La chute se juge à la livraison du fait, pas à l'instant du solde : un
 * pointage refait entre la correction et cette livraison tombe aussi. Le sens
 * sûr — l'équipe repointe, aucune facture ne part sur un montant que
 * personne n'a vu.
 */
@Injectable()
@DurableHandler({ type: ORDER_BILLING_SETTLED, subscriber: DROP_POINTAGE_ON_BILLING_SETTLED })
export class DropPointageOnBillingSettled implements DurableSubscriber {
  constructor(
    private readonly fall: PointageFall,
    private readonly clock: Clock,
  ) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const orderId = OrderBillingSettledFact.orderIdOf(delivery.payload);
    if (delivery.payload["write"] !== CORRECTED) {
      return;
    }
    // Sous l'unité de travail que le relais ouvre pour l'abonné : le verrou
    // de la commande et le retrait partent ensemble.
    await this.fall.drop(orderId, "settlement_corrected", this.clock.now());
  }
}
