import type { EventDetailView, EventOrderView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import {
  type EventLinkedOrder,
  EventLinkedOrders,
  EventQuotes,
} from "../../../channels/commerce/index.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { type EventOrderDetailRecord, EventReader } from "../../domain/ports/event.reader.js";
import { GetEventQuery } from "./get-event.query.js";

/**
 * Sert le détail d'un événement — 404 s'il n'existe pas. L'état du devis se lit
 * en comptabilité et celui des commandes de l'atelier au commerce, à chaque fois : ils y
 * changent sans passer par ici.
 */
@QueryHandler(GetEventQuery)
export class GetEventHandler implements IQueryHandler<GetEventQuery, EventDetailView> {
  constructor(
    private readonly events: EventReader,
    private readonly quotes: EventQuotes,
    private readonly linkedOrders: EventLinkedOrders,
  ) {}

  async execute(query: GetEventQuery): Promise<EventDetailView> {
    const record = await this.events.detail(query.eventId);
    if (record === null) {
      throw new EventNotFoundError(query.eventId);
    }
    const { quoteId, ...detail } = record;
    const [quote, linked] = await Promise.all([
      quoteId === null ? null : this.quotes.find(quoteId),
      this.linkedTo(detail.orders),
    ]);
    return {
      ...detail,
      orders: detail.orders.map((order) => orderView(order, linked)),
      quote: quote === null ? null : { id: quote.id, number: quote.number, state: quote.state },
    };
  }

  /** Toutes en UNE lecture ; aucune si rien n'est parti à l'atelier. */
  private async linkedTo(
    orders: readonly EventOrderDetailRecord[],
  ): Promise<ReadonlyMap<string, EventLinkedOrder>> {
    const ids = orders.flatMap(({ supplyLink }) =>
      supplyLink === null ? [] : [supplyLink.orderId],
    );
    const linked = ids.length === 0 ? [] : await this.linkedOrders.find(ids);
    return new Map(linked.map((order) => [order.orderId, order]));
  }
}

function orderView(
  { supplyLink, ...order }: EventOrderDetailRecord,
  linked: ReadonlyMap<string, EventLinkedOrder>,
): EventOrderView {
  const found = supplyLink === null ? undefined : linked.get(supplyLink.orderId);
  return {
    ...order,
    supplyOrder: supplyLink === null || found === undefined ? null : { ...supplyLink, ...found },
  };
}
