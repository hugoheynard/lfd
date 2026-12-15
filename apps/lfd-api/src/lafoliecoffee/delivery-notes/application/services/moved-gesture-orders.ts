import { Injectable } from "@nestjs/common";

import { PendingProposalsReader } from "../../../accounting/adjustments/domain/ports/pending-proposals.reader.js";
import { QuotedOrdersReader } from "../../../orders/domain/ports/quoted-orders.reader.js";
import {
  MovableGestureOrdersReader,
  type MovableGestureOrder,
} from "../../../orders/supplement/domain/ports/movable-gesture-orders.reader.js";
import type { DeliveryNoteSource } from "../../domain/entities/delivery-note.js";
import {
  MovedGestureOrderRefusedError,
  type MovedGestureOrderRefusal,
} from "../../domain/errors/note-gesture-errors.js";
import { DeliveredCorrectionsReader } from "../../domain/ports/delivered-corrections.reader.js";
import { OrderBillingCloser } from "./order-billing-closer.js";

/** Un complément « geste », et pourquoi il ne se ramène pas ; `null` : il le peut. */
export interface MovableGestureOrderVerdict {
  readonly order: MovableGestureOrder;
  readonly refusal: MovedGestureOrderRefusal | null;
}

type Origin = Pick<DeliveryNoteSource, "orderId" | "orderNumber">;

/**
 * **Quels compléments « geste commercial » se ramènent sur le bon de leur
 * origine** (`plan-geste-sur-le-bon.md`, § 4.2) — une règle, trois lecteurs :
 * l'état qui ouvre la revue, son aperçu, et le geste sous le verrou des lignes
 * `orders`. Ce qui concerne l'origine elle-même (son engagement, son devis, sa
 * base figée) est jugé par le juge du livré corrigé.
 */
@Injectable()
export class MovedGestureOrders {
  constructor(
    private readonly movable: MovableGestureOrdersReader,
    private readonly corrections: DeliveredCorrectionsReader,
    private readonly proposals: PendingProposalsReader,
    private readonly quotes: QuotedOrdersReader,
    private readonly billing: OrderBillingCloser,
  ) {}

  /** Les compléments de cette commande, chacun avec son verdict. */
  async verdictsOn(originOrderId: string): Promise<readonly MovableGestureOrderVerdict[]> {
    const orders = await this.movable.onOrigin(originOrderId);
    const verdicts: MovableGestureOrderVerdict[] = [];
    // Séquentiel : sous une unité de travail, ces lectures partagent une connexion.
    for (const order of orders) {
      verdicts.push({ order, refusal: await this.refusalOf(order) });
    }
    return verdicts;
  }

  /**
   * Les compléments demandés, chacun une fois, tous ramenables.
   *
   * @throws {MovedGestureOrderRefusedError} le premier qui ne l'est pas.
   */
  async examine(
    origin: Origin,
    orderIds: readonly string[],
  ): Promise<readonly MovableGestureOrder[]> {
    if (orderIds.length === 0) {
      return [];
    }
    const orders = new Map(
      (await this.movable.onOrigin(origin.orderId)).map((order) => [order.orderId, order]),
    );
    const examined: MovableGestureOrder[] = [];
    for (const orderId of new Set(orderIds)) {
      const order = orders.get(orderId);
      if (order === undefined) {
        throw new MovedGestureOrderRefusedError(origin.orderNumber, "La commande demandée", {
          kind: "unknown",
        });
      }
      const refusal = await this.refusalOf(order);
      if (refusal !== null) {
        throw new MovedGestureOrderRefusedError(origin.orderNumber, order.orderNumber, refusal);
      }
      examined.push(order);
    }
    return examined;
  }

  private async refusalOf(order: MovableGestureOrder): Promise<MovedGestureOrderRefusal | null> {
    const { orderId } = order;
    if (!order.handedOver) {
      return { kind: "not_handed_over" };
    }
    if (order.lines.some((line) => line.gesture === null)) {
      return { kind: "gesture_unreadable" };
    }
    if ((await this.corrections.liveDepartingFor([orderId])).has(orderId)) {
      return { kind: "corrected" };
    }
    if ((await this.proposals.pendingAmong([orderId])).has(orderId)) {
      return { kind: "proposal_pending" };
    }
    const quote = await this.quotes.awaitingQuoteOf(orderId);
    if (quote !== null) {
      return { kind: "quoted", quoteNumber: quote.quoteNumber };
    }
    return (await this.billing.isEngaged(orderId)) ? { kind: "engaged" } : null;
  }
}
