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
    const entered = tickets.map((t) => t.snapshot()).filter(({ state }) => state === "used");
    if (entered.length === 0) {
      return;
    }
    // Un seul aller-retour, quel que soit le lot : 500 écritures en série
    // dépasseraient le délai de la transaction, et le lot rejoué échouerait toujours.
    await this.prisma.$executeRaw`
      UPDATE "folie_event"."ticket" AS t
         SET "state" = 'used', "first_entry_at" = e."at", "first_entry_passage" = e."passage"
        FROM unnest(
               ${entered.map(({ id }) => id)}::text[],
               ${entered.map(({ legalEntityId }) => legalEntityId)}::text[],
               ${entered.map(({ firstEntryAt }) => firstEntryAt)}::timestamptz[],
               ${entered.map(({ firstEntryPassage }) => firstEntryPassage)}::text[]
             ) AS e("id", "legal_entity_id", "at", "passage")
       WHERE t."id" = e."id" AND t."legal_entity_id" = e."legal_entity_id" AND t."state" = 'valid'`;
  }
}
