import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ticketTypesOf, type DoorCursor, type DoorScope } from "../domain/door-roster.js";
import { DoorChangesReader } from "../domain/ports/door-roster.reader.js";
import {
  doorTicketTypeView,
  doorTicketView,
  type FolieEventDoorChangesView,
} from "./door-session.views.js";

/** Une page : de quoi rattraper une coupure de réseau sans tenir la base. */
export const DOOR_CHANGES_PAGE = 500;

export class ListDoorChangesQuery {
  constructor(
    readonly scope: DoorScope,
    readonly since: DoorCursor,
  ) {}
}

/**
 * **Ce qui a changé depuis le curseur du téléphone** (`plan-e3.md`, § 6.4) :
 * les billets émis, rendus ou annulés, chacun dans son dernier état. Une
 * page pleine rend le curseur de son dernier billet ; le téléphone redemande.
 */
@QueryHandler(ListDoorChangesQuery)
export class ListDoorChangesHandler implements IQueryHandler<
  ListDoorChangesQuery,
  FolieEventDoorChangesView
> {
  constructor(private readonly changes: DoorChangesReader) {}

  async execute({ scope, since }: ListDoorChangesQuery): Promise<FolieEventDoorChangesView> {
    const { tickets, cursor, complete } = await this.changes.changesSince(
      scope,
      since,
      DOOR_CHANGES_PAGE,
    );
    return {
      ticketTypes: ticketTypesOf(tickets).map(doorTicketTypeView),
      tickets: tickets.map(doorTicketView),
      cursor: cursor.toString(),
      complete,
    };
  }
}
