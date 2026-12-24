import type { FolieEventEventPageView, FolieEventEventRowView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { TakenSeats, type SeatsTaken } from "../../../ticketing/channels/index.js";
import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { EventSpaces, type EventSpace } from "../../channels/event-spaces.js";
import { EventSearch, type EventCriteria } from "../domain/ports/event-search.js";
import type { EventRecord } from "../domain/ports/event.reader.js";
import { cursorText } from "./event-cursor.js";
import { eventSummaryView } from "./event.views.js";

/** Deux à trois semaines d'un programme chargé. */
export const EVENTS_PER_PAGE = 30;

export class SearchEventsQuery {
  constructor(
    readonly criteria: EventCriteria,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Une page de la liste des événements**, avec leur remplissage : le même compte que
 * « La semaine », lu pour cette page seulement.
 */
@QueryHandler(SearchEventsQuery)
export class SearchEventsHandler implements IQueryHandler<
  SearchEventsQuery,
  FolieEventEventPageView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly search: EventSearch,
    private readonly seats: TakenSeats,
    private readonly spaces: EventSpaces,
    private readonly clock: Clock,
  ) {}

  async execute({ criteria, staffUserId }: SearchEventsQuery): Promise<FolieEventEventPageView> {
    const scope = await this.scopes.of(staffUserId);
    const { records, next } = await this.search.page(
      criteria,
      this.clock.now(),
      EVENTS_PER_PAGE,
      scope,
    );
    if (records.length === 0) {
      return { items: [], nextCursor: null };
    }
    const eventIds = records.map(({ event }) => event.id);
    const [seats, spaces] = await Promise.all([
      this.seats.of(eventIds, scope.legalEntityIds),
      this.spaces.of(eventIds, scope.legalEntityIds),
    ]);
    return {
      items: records.map((record) => rowView(record, seats, spaces.get(record.event.id) ?? [])),
      nextCursor: next === null ? null : cursorText(next),
    };
  }
}

function rowView(
  record: EventRecord,
  { bySession }: SeatsTaken,
  spaces: readonly EventSpace[],
): FolieEventEventRowView {
  const { event } = record;
  return {
    ...eventSummaryView(record),
    sessions: event.sessions.map(({ id, startsAt, endsAt, capacity }) => ({
      id,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      capacity,
      taken: bySession.get(id) ?? 0,
    })),
    spaces: spaces.map(({ name }) => name),
    featured: event.featured,
    soldOut: event.soldOut,
    sellsAfterStart: event.sellsAfterStart,
  };
}
