import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { DoorScope } from "../domain/door-roster.js";
import { DoorTicketSearch } from "../domain/ports/door-ticket-search.js";
import { doorTicketView, type FolieEventDoorTicketView } from "./door-session.views.js";

/** De quoi choisir à l'œil sur un écran de téléphone, pas de quoi parcourir la liste. */
export const DOOR_SEARCH_LIMIT = 20;

export class SearchDoorTicketsQuery {
  constructor(
    readonly scope: DoorScope,
    readonly text: string,
  ) {}
}

/**
 * **Chercher un billet à la porte, en ligne** (`plan-e3.md`, § 7.2) : par le
 * code dicté ou par une partie du nom, dans la séance de l'accès seulement.
 */
@QueryHandler(SearchDoorTicketsQuery)
export class SearchDoorTicketsHandler implements IQueryHandler<
  SearchDoorTicketsQuery,
  readonly FolieEventDoorTicketView[]
> {
  constructor(private readonly search: DoorTicketSearch) {}

  async execute({
    scope,
    text,
  }: SearchDoorTicketsQuery): Promise<readonly FolieEventDoorTicketView[]> {
    const tickets = await this.search.search(scope, text.trim(), DOOR_SEARCH_LIMIT);
    return tickets.map(doorTicketView);
  }
}
