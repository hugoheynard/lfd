import { Injectable } from "@nestjs/common";

import { EventLinkedOrders } from "../../../channels/commerce/index.js";
import type { OpenSupplyOrder } from "../../../event/domain/entities/event-order-book.js";
import { LiveSupplyLinks } from "../../domain/ports/live-supply-links.js";

/**
 * **Les commandes de l'événement que l'atelier doit encore faire ou remettre.** À lire
 * dans la transaction du geste, une fois l'événement verrouillé : aucune ne peut alors
 * s'y ajouter.
 */
@Injectable()
export class OpenSupplyOrders {
  constructor(
    private readonly links: LiveSupplyLinks,
    private readonly orders: EventLinkedOrders,
  ) {}

  async ofEvent(eventId: string): Promise<readonly OpenSupplyOrder[]> {
    const links = await this.links.ofEvent(eventId);
    if (links.length === 0) {
      return [];
    }
    const orders = await this.orders.find(links.map(({ orderId }) => orderId));
    const open = new Map(
      orders.filter(({ state }) => state === "open").map((order) => [order.orderId, order]),
    );
    return links.flatMap(({ eventOrderId, orderId }) => {
      const order = open.get(orderId);
      return order === undefined ? [] : [{ eventOrderId, orderNumber: order.orderNumber }];
    });
  }
}
