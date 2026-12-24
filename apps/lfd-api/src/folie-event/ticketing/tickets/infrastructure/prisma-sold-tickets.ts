import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SoldTickets } from "../../channels/sold-tickets.js";

@Injectable()
export class PrismaSoldTickets extends SoldTickets {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async bySession(
    eventIds: readonly string[],
    legalEntityIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>> {
    if (eventIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieEventTicket.groupBy({
      by: ["sessionId"],
      where: {
        eventId: { in: [...eventIds] },
        legalEntityId: { in: [...legalEntityIds] },
        state: { in: ["valid", "used"] },
      },
      _count: { _all: true },
    });
    return new Map(rows.map(({ sessionId, _count }) => [sessionId, _count._all]));
  }
}
