import type { FolieEventSeatsView } from "./event-seats.views.js";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { TakenSeats, type SeatsTaken } from "../../../ticketing/channels/index.js";
import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import type { EventSnapshot } from "../domain/entities/event.js";
import { seatsLeft } from "../domain/entities/seats-in-use.js";
import { EventNotFoundError } from "../domain/errors/event-errors.js";
import { EventReader } from "../domain/ports/event.reader.js";

export class GetEventSeatsQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Les places d'un événement** pour l'équipe (`plan-e2.md`, § 8.2) : la
 * capacité et les quotas que le programme tient, les places prises que la
 * billetterie compte, et ce qui reste — le même compte que la page publique.
 * Hors des sociétés de la personne, l'événement répond comme s'il n'existait pas.
 */
@QueryHandler(GetEventSeatsQuery)
export class GetEventSeatsHandler implements IQueryHandler<
  GetEventSeatsQuery,
  FolieEventSeatsView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: EventReader,
    private readonly taken: TakenSeats,
  ) {}

  /** @throws {EventNotFoundError} inconnu, ou d'une société que la personne ne gère pas. */
  async execute(query: GetEventSeatsQuery): Promise<FolieEventSeatsView> {
    const record = await this.reader.one(query.id, await this.scopes.of(query.staffUserId));
    if (record === null) {
      throw new EventNotFoundError();
    }
    const { event } = record;
    return seatsView(event, await this.taken.of([event.id], [event.legalEntityId]));
  }
}

function seatsView(
  { sessions, ticketTypes }: EventSnapshot,
  taken: SeatsTaken,
): FolieEventSeatsView {
  return {
    sessions: sessions.map(({ id, startsAt, capacity }) => {
      const count = taken.bySession.get(id) ?? 0;
      return {
        id,
        startsAt: startsAt.toISOString(),
        capacity,
        taken: count,
        remaining: seatsLeft(capacity, count),
      };
    }),
    ticketTypes: ticketTypes.map(({ id, name, quota }) => {
      const count = taken.byTicketType.get(id) ?? 0;
      return {
        id,
        name,
        quota,
        taken: count,
        remaining: quota === null ? null : seatsLeft(quota, count),
      };
    }),
  };
}
