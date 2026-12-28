import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { GuestSeatsReader } from "../../../../seating/channels/guests/index.js";
import { seatingSubjectOf } from "../../seating/domain/seating-subject.js";
import type { DoorScope } from "../domain/door-roster.js";
import { DoorTicketSearch } from "../domain/ports/door-ticket-search.js";
import { doorTicketView, type FolieEventDoorFoundTicketView } from "./door-session.views.js";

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
 * code dicté ou par une partie du nom, dans la séance de l'accès seulement ; avec
 * sa table et sa place, s'il en a.
 */
@QueryHandler(SearchDoorTicketsQuery)
export class SearchDoorTicketsHandler implements IQueryHandler<
  SearchDoorTicketsQuery,
  readonly FolieEventDoorFoundTicketView[]
> {
  constructor(
    private readonly search: DoorTicketSearch,
    private readonly seats: GuestSeatsReader,
  ) {}

  async execute({
    scope,
    text,
  }: SearchDoorTicketsQuery): Promise<readonly FolieEventDoorFoundTicketView[]> {
    const tickets = await this.search.search(scope, text.trim(), DOOR_SEARCH_LIMIT);
    if (tickets.length === 0) {
      return [];
    }
    const seats = await this.seats.of(seatingSubjectOf(scope.sessionId));
    return tickets.map((ticket) => ({
      ...doorTicketView(ticket),
      seat: seats.get(ticket.id) ?? null,
    }));
  }
}
