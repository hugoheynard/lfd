import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TicketEntries } from "../domain/ports/ticket-entries.js";
import { Ticket } from "../domain/ticket.js";
import { ticketSnapshotOf } from "./ticket.mapper.js";

@Injectable()
export class PrismaTicketEntries extends TicketEntries {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lockWithin(
    ticketIds: readonly string[],
    legalEntityId: string,
  ): Promise<readonly Ticket[]> {
    if (ticketIds.length === 0) {
      return [];
    }
    const ids = [...new Set(ticketIds)];
    // Le verrou d'abord, dans l'ordre des identifiants ; la ligne se relit ensuite, à jour.
    await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT "id" FROM "folie_event"."ticket"
       WHERE "id" = ANY(${ids}) AND "legal_entity_id" = ${legalEntityId}
       ORDER BY "id"
         FOR UPDATE`;
    const rows = await this.prisma.folieEventTicket.findMany({
      where: { id: { in: ids }, legalEntityId },
      orderBy: { id: "asc" },
    });
    return rows.map((row) => Ticket.restore(ticketSnapshotOf(row)));
  }

  async saveEntries(tickets: readonly Ticket[]): Promise<void> {
    for (const ticket of tickets) {
      const { id, legalEntityId, state, firstEntryAt, firstEntryPassage } = ticket.snapshot();
      if (state !== "used") {
        continue;
      }
      await this.prisma.folieEventTicket.updateMany({
        where: { id, legalEntityId, state: "valid" },
        data: { state, firstEntryAt, firstEntryPassage },
      });
    }
  }
}
