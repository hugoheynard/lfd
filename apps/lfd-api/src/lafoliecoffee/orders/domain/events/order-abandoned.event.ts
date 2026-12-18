import type { DurableEvent, DurableFact } from "../../../../platform/outbox/durable-event.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import type { AbandonedSettlement } from "../ports/order.repository.js";

/** Nom STABLE du fait, clé de routage vers `@DurableHandler`. */
export const ORDER_ABANDONED = "order.abandoned";

const SETTLEMENTS: readonly AbandonedSettlement[] = ["cancelled", "failed"];

/**
 * **Le client a abandonné le règlement de sa commande** — fait durable, écrit
 * dans la boîte d'envoi par la transaction qui écrit l'abandon.
 *
 * Distinct d'{@link OrderPaymentFailedEvent} (cause `abandoned`), publié par le
 * même geste : celui-là dit qu'un règlement est MORT et fait parler le
 * courriel et la cloche ; celui-ci dit qu'une PERSONNE a agi, et entre au
 * journal. Une annulation qui ne vivrait que sur la colonne `status`, qu'on
 * peut réécrire, n'atteste rien. Clé `order.abandoned:<orderId>`.
 */
export class OrderAbandonedEvent implements DurableEvent {
  constructor(
    readonly orderId: string,
    readonly orderNumber: string,
    /** L'auteur, seul à pouvoir abandonner (Q2) — le sujet de la trace. */
    readonly placedByUserId: string,
    /** Ce que l'abandon a écrit : annulée (public), ou règlement tombé (pro). */
    readonly outcome: AbandonedSettlement,
  ) {}

  durableFact(): DurableFact {
    return {
      type: ORDER_ABANDONED,
      key: `${ORDER_ABANDONED}:${this.orderId}`,
      payload: {
        orderId: this.orderId,
        orderNumber: this.orderNumber,
        placedByUserId: this.placedByUserId,
        outcome: this.outcome,
      },
    };
  }

  /** @throws {OrderAbandonedPayloadError} une charge hors forme — faute d'émetteur. */
  static fromPayload(payload: Readonly<Record<string, unknown>>): OrderAbandonedEvent {
    const text = (key: string): string | null => {
      const value = payload[key];
      return typeof value === "string" && value.length > 0 ? value : null;
    };
    const orderId = text("orderId");
    const orderNumber = text("orderNumber");
    const placedByUserId = text("placedByUserId");
    const outcome = SETTLEMENTS.find((known) => known === payload["outcome"]);
    if (
      orderId === null ||
      orderNumber === null ||
      placedByUserId === null ||
      outcome === undefined
    ) {
      throw new OrderAbandonedPayloadError();
    }
    return new OrderAbandonedEvent(orderId, orderNumber, placedByUserId, outcome);
  }
}

/** Un fait `order.abandoned` illisible : le témoin de l'abandon n'est pas écrit. */
export class OrderAbandonedPayloadError extends TechnicalError {
  constructor() {
    super(
      "order_abandoned.payload_invalid",
      "Le fait « règlement abandonné » reçu est illisible (commande, auteur ou issue manquant) : " +
        "son témoin n'a pas été écrit au journal. Le message reste dans la boîte d'envoi ; " +
        "corriger l'émetteur puis le rejouer depuis la carte de santé.",
    );
  }
}
