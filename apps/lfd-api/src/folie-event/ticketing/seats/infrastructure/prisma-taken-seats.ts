import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TakenSeats, type SeatsTaken } from "../../channels/taken-seats.js";

@Injectable()
export class PrismaTakenSeats extends TakenSeats {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(eventIds: readonly string[], legalEntityIds: readonly string[]): Promise<SeatsTaken> {
    const where = { eventId: { in: [...eventIds] }, legalEntityId: { in: [...legalEntityIds] } };
    // L'une après l'autre : dans une transaction, le client n'en mène qu'une à la fois.
    const sessions = await this.prisma.folieEventSeatStock.findMany({
      where,
      select: { sessionId: true, taken: true },
    });
    const ticketTypes = await this.prisma.folieEventTicketTypeStock.findMany({
      where,
      select: { ticketTypeId: true, taken: true, sold: true, highWater: true },
    });
    return {
      bySession: new Map(sessions.map(({ sessionId, taken }) => [sessionId, taken])),
      byTicketType: new Map(ticketTypes.map(({ ticketTypeId, taken }) => [ticketTypeId, taken])),
      rankByTicketType: new Map(
        ticketTypes.map(({ ticketTypeId, sold, highWater }) => [
          ticketTypeId,
          Math.max(highWater, sold),
        ]),
      ),
    };
  }
}
