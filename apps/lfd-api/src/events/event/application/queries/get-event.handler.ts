import type { EventDetailView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { EventQuotes } from "../../../channels/commerce/index.js";
import { EventNotFoundError } from "../../domain/errors/event-errors.js";
import { EventReader } from "../../domain/ports/event.reader.js";
import { GetEventQuery } from "./get-event.query.js";

/**
 * Sert le détail d'un événement — 404 s'il n'existe pas. L'état du devis se lit
 * en comptabilité à chaque fois : il y change sans passer par ici.
 */
@QueryHandler(GetEventQuery)
export class GetEventHandler implements IQueryHandler<GetEventQuery, EventDetailView> {
  constructor(
    private readonly events: EventReader,
    private readonly quotes: EventQuotes,
  ) {}

  async execute(query: GetEventQuery): Promise<EventDetailView> {
    const record = await this.events.detail(query.eventId);
    if (record === null) {
      throw new EventNotFoundError(query.eventId);
    }
    const { quoteId, ...detail } = record;
    const quote = quoteId === null ? null : await this.quotes.find(quoteId);
    return {
      ...detail,
      quote: quote === null ? null : { id: quote.id, number: quote.number, state: quote.state },
    };
  }
}
