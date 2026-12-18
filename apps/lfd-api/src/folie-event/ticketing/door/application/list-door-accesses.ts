import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { CompanyWalls, DoorSessions } from "../../../programme/channels/index.js";
import { DoorSessionNotFoundError } from "../domain/door-errors.js";
import { DoorAccessReader } from "../domain/ports/door-access.reader.js";
import { doorAccessView, type FolieEventDoorAccessView } from "./door-access.views.js";

export class ListDoorAccessesQuery {
  constructor(
    readonly sessionId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Les accès de porte d'une séance** (`plan-e3.md`, § 7.1), le plus récent
 * d'abord, avec leur état à l'heure du serveur. La séance se cherche dans les
 * sociétés de la personne, et la liste se lit dans la sienne.
 */
@QueryHandler(ListDoorAccessesQuery)
export class ListDoorAccessesHandler implements IQueryHandler<
  ListDoorAccessesQuery,
  readonly FolieEventDoorAccessView[]
> {
  constructor(
    private readonly scopes: CompanyWalls,
    private readonly sessions: DoorSessions,
    private readonly accesses: DoorAccessReader,
    private readonly clock: Clock,
  ) {}

  /** @throws {DoorSessionNotFoundError} la séance n'existe pas, ou est hors du mur. */
  async execute({
    sessionId,
    staffUserId,
  }: ListDoorAccessesQuery): Promise<readonly FolieEventDoorAccessView[]> {
    const scope = await this.scopes.of(staffUserId);
    const session = await this.sessions.of(sessionId, scope.legalEntityIds);
    if (session === null) {
      throw new DoorSessionNotFoundError();
    }
    const at = this.clock.now();
    const accesses = await this.accesses.listOf(session.sessionId, session.legalEntityId);
    return accesses.map((access) => doorAccessView(access, at));
  }
}
