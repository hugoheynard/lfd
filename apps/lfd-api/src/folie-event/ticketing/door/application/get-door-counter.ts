import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, DoorSessions } from "../../../programme/channels/index.js";
import type { DoorPageRequest } from "../domain/door-flags.js";
import { DoorSessionNotFoundError } from "../domain/door-errors.js";
import { doorPresenceOf } from "../domain/door-presence.js";
import { DoorFlaggedPassagesReader } from "../domain/ports/door-flagged-passages.reader.js";
import { DoorPresenceReader } from "../domain/ports/door-presence.reader.js";
import { DoorTicketTallyReader } from "../domain/ports/door-ticket-tally.reader.js";
import { doorCounterView, type FolieEventDoorCounterView } from "./door-counter.views.js";

export class GetDoorCounterQuery {
  constructor(
    readonly sessionId: string,
    readonly page: DoorPageRequest,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Le compteur de la porte d'une séance** (`plan-e3.md`, § 7.1), pour
 * l'équipe : les billets entrés et attendus, les passages, les présents
 * jugés contre le maximum du lieu, et une page des passages signalés. La
 * séance se cherche dans les sociétés de la personne ; chaque compte se lit
 * dans la sienne.
 */
@QueryHandler(GetDoorCounterQuery)
export class GetDoorCounterHandler implements IQueryHandler<
  GetDoorCounterQuery,
  FolieEventDoorCounterView
> {
  constructor(
    private readonly scopes: CompanyWalls,
    private readonly sessions: DoorSessions,
    private readonly tallies: DoorTicketTallyReader,
    private readonly presences: DoorPresenceReader,
    private readonly flagged: DoorFlaggedPassagesReader,
  ) {}

  /** @throws {DoorSessionNotFoundError} la séance n'existe pas, ou est hors du mur. */
  async execute({
    sessionId,
    page,
    staffUserId,
  }: GetDoorCounterQuery): Promise<FolieEventDoorCounterView> {
    const scope = await this.scopes.of(staffUserId);
    const session = await this.sessions.of(sessionId, scope.legalEntityIds);
    if (session === null) {
      throw new DoorSessionNotFoundError();
    }
    const wall = { legalEntityId: session.legalEntityId, sessionId: session.sessionId };
    const [tally, counts, flagged] = await Promise.all([
      this.tallies.of(wall),
      this.presences.of(wall),
      this.flagged.pageOf(wall, page),
    ]);
    const presence = doorPresenceOf(counts, session.maxAttendance);
    return doorCounterView(tally, presence, session.maxAttendance, flagged, page);
  }
}
