import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DoorSessions } from "../../../programme/channels/index.js";
import { TicketVerificationKeys } from "../../keys/domain/ticket-verification-keys.js";
import { DoorSessionNotFoundError } from "../domain/door-errors.js";
import { ticketTypesOf, type DoorScope } from "../domain/door-roster.js";
import { doorPresenceOf } from "../domain/door-presence.js";
import { DoorAccessReader } from "../domain/ports/door-access.reader.js";
import { DoorRosterReader } from "../domain/ports/door-roster.reader.js";
import {
  doorTicketTypeView,
  doorTicketView,
  type FolieEventDoorSessionView,
} from "./door-session.views.js";

export class LoadDoorSessionQuery {
  constructor(readonly scope: DoorScope) {}
}

/**
 * **Charger la séance sur le téléphone** (`plan-e3.md`, § 7.2) : la séance,
 * ses portes, ses tarifs, ses billets (sans e-mail), les clés publiques, le
 * curseur d'où demander les changements, et le compteur de présence (§ 6.5).
 *
 * Les tarifs sont ceux que portent les billets, sous le nom qu'ils copient :
 * c'est ce que le téléphone a à afficher, et la billetterie n'entre pas dans
 * les tables du programme.
 */
@QueryHandler(LoadDoorSessionQuery)
export class LoadDoorSessionHandler implements IQueryHandler<
  LoadDoorSessionQuery,
  FolieEventDoorSessionView
> {
  constructor(
    private readonly sessions: DoorSessions,
    private readonly roster: DoorRosterReader,
    private readonly keys: TicketVerificationKeys,
    private readonly accesses: DoorAccessReader,
  ) {}

  /**
   * @throws {TicketingKeysMissingError} les clés du QR ne sont pas posées.
   * @throws {DoorSessionNotFoundError} la séance a été retirée de son événement.
   */
  async execute({ scope }: LoadDoorSessionQuery): Promise<FolieEventDoorSessionView> {
    const verificationKeys = this.keys.publicKeys();
    const session = await this.sessions.of(scope.sessionId, [scope.legalEntityId]);
    if (session === null) {
      throw new DoorSessionNotFoundError();
    }
    const { tickets, presence, cursor } = await this.roster.rosterOf(scope);
    const doors = await this.accesses.listOf(scope.sessionId, scope.legalEntityId);
    return {
      session: {
        id: session.sessionId,
        title: session.title,
        doorsAt: session.doorsAt.toISOString(),
        startsAt: session.startsAt.toISOString(),
        endsAt: session.endsAt.toISOString(),
        maxAttendance: session.maxAttendance,
      },
      doors: doors.map((access) => {
        const { id, label } = access.snapshot();
        return { id, label };
      }),
      ticketTypes: ticketTypesOf(tickets).map(doorTicketTypeView),
      tickets: tickets.map(doorTicketView),
      verificationKeys: [...verificationKeys],
      presence: doorPresenceOf(presence, session.maxAttendance),
      cursor: cursor.toString(),
    };
  }
}
