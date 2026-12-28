import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SeatableTickets } from "../domain/ports/seatable-tickets.js";
import type { SeatableTicket } from "../domain/session-bookings.js";
import { originOf } from "./ticket-origin.js";

const ALIVE = ["valid", "used"];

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
        transferId: true,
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
