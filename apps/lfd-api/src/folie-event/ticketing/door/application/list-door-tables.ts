import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { GuestSeatsReader } from "../../../../seating/channels/guests/index.js";
import { seatingSubjectOf } from "../../seating/domain/seating-subject.js";
import type { DoorScope } from "../domain/door-roster.js";
import type { FolieEventDoorTablesView } from "./door-session.views.js";

export class ListDoorTablesQuery {
  constructor(readonly scope: DoorScope) {}
}

/**
 * **Où envoyer chaque billet**, pour les téléphones de la porte. À part de la liste
 * chargée : le plan bouge sans que les billets changent, et le curseur de la porte
 * ne suit que les billets.
 */
@QueryHandler(ListDoorTablesQuery)
export class ListDoorTablesHandler implements IQueryHandler<
  ListDoorTablesQuery,
  FolieEventDoorTablesView
> {
  constructor(private readonly seats: GuestSeatsReader) {}

  async execute({ scope }: ListDoorTablesQuery): Promise<FolieEventDoorTablesView> {
    const seats = await this.seats.of(seatingSubjectOf(scope.sessionId));
    return { seats: [...seats].map(([ticketId, seat]) => ({ ticketId, ...seat })) };
  }
}
