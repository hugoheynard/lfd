import { Injectable } from "@nestjs/common";

import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SeatableTickets } from "../domain/ports/seatable-tickets.js";
import type { SeatableTicket } from "../domain/session-bookings.js";

const ALIVE = ["valid", "used"];

interface OriginColumns {
  readonly purchaseId: string | null;
  readonly registrationId: string | null;
  readonly offerId: string | null;
  readonly reissuedOfferId: string | null;
}

@Injectable()
export class PrismaSeatableTickets extends SeatableTickets {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(sessionId: string): Promise<readonly SeatableTicket[]> {
    const rows = await this.prisma.folieEventTicket.findMany({
      where: { sessionId, state: { in: ALIVE } },
      select: {
        id: true,
        purchaseId: true,
        registrationId: true,
        offerId: true,
        reissuedOfferId: true,
        holderName: true,
        attendeeName: true,
        attendeeRev: true,
        ticketTypeId: true,
      },
      orderBy: [{ issuedAt: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => ({
      id: row.id,
      origin: originOf(row),
      holderName: row.holderName,
      attendeeName: row.attendeeName,
      attendeeRev: row.attendeeRev,
      ticketTypeId: row.ticketTypeId,
    }));
  }

  async ticketTypesOf(sessionId: string): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.folieEventTicket.groupBy({
      by: ["ticketTypeId"],
      where: { sessionId, state: { in: ALIVE } },
    });
    return new Set(rows.map(({ ticketTypeId }) => ticketTypeId));
  }
}

/** Une origine et une seule (`ticket_issued_by`, en SQL). */
function originOf(row: OriginColumns): SeatableTicket["origin"] {
  if (row.purchaseId !== null) {
    return { kind: "purchase", id: row.purchaseId };
  }
  if (row.registrationId !== null) {
    return { kind: "registration", id: row.registrationId };
  }
  const offerId = row.offerId ?? row.reissuedOfferId;
  if (offerId === null) {
    throw new CorruptedRecordError("folie_event.ticket.origin");
  }
  return { kind: "offer", id: offerId };
}
