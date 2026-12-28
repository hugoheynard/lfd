import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { TicketingKeysMissingError } from "../../keys/domain/key-errors.js";
import { TicketVerificationKeys } from "../../keys/domain/ticket-verification-keys.js";
import { ticketTypesOf, type DoorCursor, type DoorScope } from "../domain/door-roster.js";
import { DoorChangesReader } from "../domain/ports/door-roster.reader.js";
import {
  doorKeysView,
  doorPassageView,
  doorTicketTypeView,
  doorTicketView,
  type FolieEventDoorChangesView,
  type FolieEventDoorKeysView,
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
 * les billets émis, rendus, annulés ou entrés, chacun dans son dernier état,
 * et les passages des portes de la séance. Une page pleine rend le curseur de
 * son dernier changement ; le téléphone redemande.
 *
 * Les clés du QR les accompagnent toujours : c'est ainsi qu'un téléphone
 * connecté apprend qu'une clé est retirée (`plan-cles-des-billets.md`, § 5).
 */
@QueryHandler(ListDoorChangesQuery)
export class ListDoorChangesHandler implements IQueryHandler<
  ListDoorChangesQuery,
  FolieEventDoorChangesView
> {
  constructor(
    private readonly changes: DoorChangesReader,
    private readonly keys: TicketVerificationKeys,
  ) {}

  async execute({ scope, since }: ListDoorChangesQuery): Promise<FolieEventDoorChangesView> {
    const { tickets, passages, cursor, complete } = await this.changes.changesSince(
      scope,
      since,
      DOOR_CHANGES_PAGE,
    );
    return {
      keys: this.keysOrNull(),
      ticketTypes: ticketTypesOf(tickets).map(doorTicketTypeView),
      tickets: tickets.map(doorTicketView),
      passages: passages.map(doorPassageView),
      cursor: cursor.toString(),
      complete,
    };
  }

  /** `null` : pas chargées. Le téléphone garde les siennes, et reçoit quand même les changements. */
  private keysOrNull(): FolieEventDoorKeysView | null {
    try {
      return doorKeysView(this.keys);
    } catch (error: unknown) {
      if (error instanceof TicketingKeysMissingError) {
        return null;
      }
      throw error;
    }
  }
}
