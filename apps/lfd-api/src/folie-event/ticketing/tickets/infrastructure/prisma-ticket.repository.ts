import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TicketRepository } from "../domain/ports/ticket.repository.js";
import { Ticket } from "../domain/ticket.js";
import { ticketRowOf, ticketSnapshotOf } from "./ticket.mapper.js";

@Injectable()
export class PrismaTicketRepository extends TicketRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async issue(tickets: readonly Ticket[]): Promise<void> {
    if (tickets.length === 0) {
      return;
    }
    await this.prisma.folieEventTicket.createMany({
      data: tickets.map((ticket) => ticketRowOf(ticket.snapshot())),
    });
  }

  async load(ticketId: string): Promise<Ticket | null> {
    const row = await this.prisma.folieEventTicket.findUnique({ where: { id: ticketId } });
    return row === null ? null : Ticket.restore(ticketSnapshotOf(row));
  }

  async saveCancellation(ticket: Ticket): Promise<boolean> {
    const { id, legalEntityId, cancelledAt, cancellationReason } = ticket.snapshot();
    const cancelled = await this.prisma.$queryRaw<readonly { id: string }[]>`
      UPDATE "folie_event"."ticket"
         SET "state" = 'cancelled', "cancelled_at" = ${cancelledAt}, "cancellation_reason" = ${cancellationReason}
       WHERE "id" = ${id} AND "legal_entity_id" = ${legalEntityId} AND "state" = 'valid'
      RETURNING "id"`;
    return cancelled.length === 1;
  }
}
