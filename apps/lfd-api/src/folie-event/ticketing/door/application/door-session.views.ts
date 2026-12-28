import type {
  FolieEventDoorChangesView,
  FolieEventDoorFoundTicketView,
  FolieEventDoorKeysView,
  FolieEventDoorPassagesView,
  FolieEventDoorPassageView,
  FolieEventDoorSessionView,
  FolieEventDoorTablesView,
  FolieEventDoorTicketTypeView,
  FolieEventDoorTicketView,
} from "@lfd/folie-event-contracts";

import type { TicketVerificationKeys } from "../../keys/domain/ticket-verification-keys.js";
import type {
  DoorCursor,
  DoorPassageChange,
  DoorTicket,
  DoorTicketType,
} from "../domain/door-roster.js";

/* Ce que le téléphone reçoit vit dans ses contrats ; aucune forme ne porte d'e-mail (`plan-e3.md`, § 7.2). */
export type {
  FolieEventDoorChangesView,
  FolieEventDoorFoundTicketView,
  FolieEventDoorKeysView,
  FolieEventDoorPassagesView,
  FolieEventDoorPassageView,
  FolieEventDoorSessionView,
  FolieEventDoorTablesView,
  FolieEventDoorTicketTypeView,
  FolieEventDoorTicketView,
};

/** Le billet, sans le nom du tarif : le tarif se lit dans `ticketTypes`. */
export function doorTicketView(ticket: DoorTicket): FolieEventDoorTicketView {
  return {
    id: ticket.id,
    code: ticket.code,
    ticketTypeId: ticket.ticketTypeId,
    state: ticket.state,
    given: ticket.given,
    resold: ticket.resold,
    holderName: ticket.holderName,
    attendeeName: ticket.attendeeName,
    firstEntryAt: ticket.firstEntryAt?.toISOString() ?? null,
    firstEntryDeviceAt: ticket.firstEntryDeviceAt?.toISOString() ?? null,
    firstEntryAccessId: ticket.firstEntryAccessId,
  };
}

/**
 * Les clés que le téléphone garde à la place des siennes.
 *
 * @throws {TicketingKeysMissingError} elles ne sont pas chargées.
 */
export function doorKeysView(keys: TicketVerificationKeys): FolieEventDoorKeysView {
  return { verificationKeys: keys.publicKeys(), withdrawnKids: keys.withdrawnKids() };
}

/** Rien à apprendre au téléphone, qui garde son curseur et ses clés. */
export function noDoorChanges(since: DoorCursor): FolieEventDoorChangesView {
  return {
    keys: null,
    ticketTypes: [],
    tickets: [],
    passages: [],
    cursor: since.toString(),
    complete: true,
  };
}

/** Un passage tel qu'une autre porte l'apprend. */
export function doorPassageView(passage: DoorPassageChange): FolieEventDoorPassageView {
  return { ...passage, deviceAt: passage.deviceAt.toISOString() };
}

/** Un tarif tel que le téléphone l'affiche. */
export function doorTicketTypeView({ id, name }: DoorTicketType): FolieEventDoorTicketTypeView {
  return { id, name };
}
