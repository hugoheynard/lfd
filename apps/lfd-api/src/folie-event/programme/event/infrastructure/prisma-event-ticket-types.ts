import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { EventTicketTypes, type EventTicketTypeIds } from "../../channels/event-ticket-types.js";

@Injectable()
export class PrismaEventTicketTypes extends EventTicketTypes {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(eventId: string, legalEntityIds: readonly string[]): Promise<EventTicketTypeIds | null> {
    const row = await this.prisma.folieEventEvent.findFirst({
      where: { id: eventId, legalEntityId: { in: [...legalEntityIds] } },
      select: {
        id: true,
        legalEntityId: true,
        number: true,
        ticketTypes: {
          where: { archivedAt: null },
          select: { id: true },
          orderBy: { position: "asc" },
        },
      },
    });
    return row === null
      ? null
      : {
          eventId: row.id,
          legalEntityId: row.legalEntityId,
          number: row.number,
          ticketTypeIds: row.ticketTypes.map(({ id }) => id),
        };
  }
}
