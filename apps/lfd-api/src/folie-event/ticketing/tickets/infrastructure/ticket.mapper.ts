import type {
  Prisma,
  FolieEventTicket as TicketRow,
} from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { localizedColumn, readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import {
  TICKET_LANGUAGES,
  type TicketCancellationReason,
  type TicketMention,
  type TicketSnapshot,
  type TicketState,
} from "../domain/ticket.js";

/** Les états qu'un billet relu peut porter ; tout autre est une corruption. */
export const TICKET_STATES: readonly TicketState[] = ["valid", "used", "cancelled"];
const MENTIONS: readonly TicketMention[] = ["free", "invitation", "paid"];
const REASONS: readonly TicketCancellationReason[] = [
  "returned_by_holder",
  "cancelled_by_team",
  "event_cancelled",
  "refunded",
  "rescheduled",
  "transferred",
  "resold",
];

/** La valeur relue, si elle est l'une de celles-ci ; sinon la ligne est corrompue. */
export function oneOf<T extends string>(values: readonly T[], value: string, field: string): T {
  const found = values.find((candidate) => candidate === value);
  if (found === undefined) {
    throw new CorruptedRecordError(field);
  }
  return found;
}

/** Une ligne `folie_event.ticket` relue ; un état ou une mention inconnus sont une corruption. */
export function ticketSnapshotOf(row: TicketRow): TicketSnapshot {
  return {
    id: row.id,
    code: row.code,
    legalEntityId: row.legalEntityId,
    eventId: row.eventId,
    sessionId: row.sessionId,
    ticketTypeId: row.ticketTypeId,
    registrationId: row.registrationId,
    offerId: row.offerId,
    purchaseId: row.purchaseId,
    reissuedFrom: row.reissuedFrom,
    reissuedOfferId: row.reissuedOfferId,
    transferId: row.transferId,
    holderName: row.holderName,
    holderEmail: row.holderEmail,
    attendeeName: row.attendeeName,
    attendeeEmail: row.attendeeEmail,
    attendeeRev: row.attendeeRev,
    guestLinkRev: row.guestLinkRev,
    print: {
      legalEntityName: row.printLegalEntityName,
      eventTitle: readLocalizedColumn(
        TICKET_LANGUAGES,
        row.printEventTitle,
        "folie_event.ticket.print_event_title",
      ),
      startsAt: row.printStartsAt,
      venueName: row.printVenueName,
      ticketTypeName: readLocalizedColumn(
        TICKET_LANGUAGES,
        row.printTicketTypeName,
        "folie_event.ticket.print_ticket_type_name",
      ),
      priceCents: row.printPriceCents,
      vatRatePercent: row.printVatRatePercent === null ? null : row.printVatRatePercent.toNumber(),
      mention: oneOf(MENTIONS, row.printMention, "folie_event.ticket.print_mention"),
    },
    state: oneOf(TICKET_STATES, row.state, "folie_event.ticket.state"),
    issuedAt: row.issuedAt,
    cancelledAt: row.cancelledAt,
    cancellationReason:
      row.cancellationReason === null
        ? null
        : oneOf(REASONS, row.cancellationReason, "folie_event.ticket.cancellation_reason"),
    cancellationNote: row.cancellationNote,
    firstEntryAt: row.firstEntryAt,
    firstEntryPassage: row.firstEntryPassage,
  };
}

/** Le billet → la ligne à insérer. */
export function ticketRowOf(ticket: TicketSnapshot): Prisma.FolieEventTicketCreateManyInput {
  const { print } = ticket;
  return {
    id: ticket.id,
    code: ticket.code,
    legalEntityId: ticket.legalEntityId,
    eventId: ticket.eventId,
    sessionId: ticket.sessionId,
    ticketTypeId: ticket.ticketTypeId,
    registrationId: ticket.registrationId,
    offerId: ticket.offerId,
    purchaseId: ticket.purchaseId,
    reissuedFrom: ticket.reissuedFrom,
    reissuedOfferId: ticket.reissuedOfferId,
    transferId: ticket.transferId,
    holderName: ticket.holderName,
    holderEmail: ticket.holderEmail,
    attendeeName: ticket.attendeeName,
    attendeeEmail: ticket.attendeeEmail,
    attendeeRev: ticket.attendeeRev,
    guestLinkRev: ticket.guestLinkRev,
    printLegalEntityName: print.legalEntityName,
    printEventTitle: localizedColumn(TICKET_LANGUAGES, print.eventTitle),
    printStartsAt: print.startsAt,
    printVenueName: print.venueName,
    printTicketTypeName: localizedColumn(TICKET_LANGUAGES, print.ticketTypeName),
    printPriceCents: print.priceCents,
    printVatRatePercent: print.vatRatePercent ?? null,
    printMention: print.mention,
    state: ticket.state,
    issuedAt: ticket.issuedAt,
    cancelledAt: ticket.cancelledAt,
    cancellationReason: ticket.cancellationReason,
    cancellationNote: ticket.cancellationNote,
    firstEntryAt: ticket.firstEntryAt,
    firstEntryPassage: ticket.firstEntryPassage,
  };
}
