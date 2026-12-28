import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { TICKET_LANGUAGES } from "../../tickets/domain/ticket.js";
import { oneOf, TICKET_STATES } from "../../tickets/infrastructure/ticket.mapper.js";
import { accessOfPassage } from "../domain/door-passage.js";
import type { DoorTicket } from "../domain/door-roster.js";

/** Les colonnes qu'un billet de la porte lit : jamais une adresse e-mail. */
export const DOOR_TICKET_COLUMNS = {
  id: true,
  code: true,
  ticketTypeId: true,
  printTicketTypeName: true,
  state: true,
  cancellationReason: true,
  holderName: true,
  attendeeName: true,
  firstEntryAt: true,
  firstEntryPassage: true,
  doorRev: true,
} as const;

/** La ligne lue par {@link DOOR_TICKET_COLUMNS}. */
export interface DoorTicketRow {
  readonly id: string;
  readonly code: string;
  readonly ticketTypeId: string;
  readonly printTicketTypeName: unknown;
  readonly state: string;
  readonly cancellationReason: string | null;
  readonly holderName: string;
  readonly attendeeName: string | null;
  readonly firstEntryAt: Date | null;
  readonly firstEntryPassage: string | null;
  readonly doorRev: bigint;
}

/** L'heure dite par le téléphone, par passage (`passageRef`). */
export type DoorEntryTimes = ReadonlyMap<string, Date>;

/** La ligne → le billet de la porte ; un état inconnu est une corruption. */
export function doorTicketOf(row: DoorTicketRow, times: DoorEntryTimes): DoorTicket {
  return {
    id: row.id,
    code: row.code,
    ticketTypeId: row.ticketTypeId,
    ticketTypeName: readLocalizedColumn(
      TICKET_LANGUAGES,
      row.printTicketTypeName,
      "folie_event.ticket.print_ticket_type_name",
    ),
    state: oneOf(TICKET_STATES, row.state, "folie_event.ticket.state"),
    given: row.cancellationReason === "transferred",
    resold: row.cancellationReason === "resold",
    holderName: row.holderName,
    attendeeName: row.attendeeName,
    firstEntryAt: row.firstEntryAt,
    firstEntryDeviceAt: times.get(row.firstEntryPassage ?? "") ?? null,
    firstEntryAccessId: accessOfPassage(row.firstEntryPassage),
  };
}
