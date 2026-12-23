import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TicketRepository, type SeenRevisions } from "../domain/ports/ticket.repository.js";
import { Ticket, type TicketSnapshot } from "../domain/ticket.js";
import { ticketRowOf, ticketSnapshotOf } from "./ticket.mapper.js";

/** Les billets annulés d'un même geste partagent leur motif, leur note et leur instant. */
function cancellationKey(ticket: TicketSnapshot): string {
  const { legalEntityId, cancelledAt, cancellationReason, cancellationNote } = ticket;
  return JSON.stringify([
    legalEntityId,
    cancelledAt?.toISOString(),
    cancellationReason,
    cancellationNote,
  ]);
}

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

  async loadWithin(ticketId: string, legalEntityIds: readonly string[]): Promise<Ticket | null> {
    const row = await this.prisma.folieEventTicket.findFirst({
      where: { id: ticketId, legalEntityId: { in: [...legalEntityIds] } },
    });
    return row === null ? null : Ticket.restore(ticketSnapshotOf(row));
  }

  async standingOfSession(sessionId: string, legalEntityId: string): Promise<readonly Ticket[]> {
    const rows = await this.prisma.folieEventTicket.findMany({
      where: { sessionId, legalEntityId, state: { in: ["valid", "used"] } },
      orderBy: { id: "asc" },
    });
    return rows.map((row) => Ticket.restore(ticketSnapshotOf(row)));
  }

  async validOfEvent(eventId: string, legalEntityId: string): Promise<readonly Ticket[]> {
    const rows = await this.prisma.folieEventTicket.findMany({
      where: { eventId, legalEntityId, state: "valid" },
      orderBy: { id: "asc" },
    });
    return rows.map((row) => Ticket.restore(ticketSnapshotOf(row)));
  }

  async saveCancellation(ticket: Ticket): Promise<boolean> {
    return (await this.saveCancellations([ticket])).has(ticket.id);
  }

  async saveAttendee(
    ticket: Ticket,
    { attendeeRev, guestLinkRev }: SeenRevisions,
  ): Promise<boolean> {
    const { id, legalEntityId, ...next } = ticket.snapshot();
    const { count } = await this.prisma.folieEventTicket.updateMany({
      where: { id, legalEntityId, state: "valid", attendeeRev, guestLinkRev },
      data: {
        attendeeName: next.attendeeName,
        attendeeEmail: next.attendeeEmail,
        attendeeRev: next.attendeeRev,
        guestLinkRev: next.guestLinkRev,
      },
    });
    return count === 1;
  }

  async saveCancellations(tickets: readonly Ticket[]): Promise<ReadonlySet<string>> {
    const groups = new Map<string, TicketSnapshot[]>();
    for (const snapshot of tickets.map((ticket) => ticket.snapshot())) {
      const key = cancellationKey(snapshot);
      groups.set(key, [...(groups.get(key) ?? []), snapshot]);
    }
    await this.lockInIdOrder(tickets.map((ticket) => ticket.snapshot()));
    const cancelled = new Set<string>();
    for (const [first, ...others] of groups.values()) {
      if (first === undefined) {
        continue;
      }
      const { legalEntityId, cancelledAt, cancellationReason, cancellationNote } = first;
      const ids = [first, ...others].map(({ id }) => id);
      const rows = await this.prisma.$queryRaw<readonly { id: string }[]>`
        UPDATE "folie_event"."ticket"
           SET "state" = 'cancelled', "cancelled_at" = ${cancelledAt},
               "cancellation_reason" = ${cancellationReason}, "cancellation_note" = ${cancellationNote}
         WHERE "id" = ANY(${ids}) AND "legal_entity_id" = ${legalEntityId} AND "state" = 'valid'
        RETURNING "id"`;
      for (const { id } of rows) {
        cancelled.add(id);
      }
    }
    return cancelled;
  }

  /**
   * Les billets dans l'ordre de leur identifiant : deux annulations croisées
   * attendent l'une l'autre sur le même billet, jamais en cercle. La ligne du
   * curseur de la porte se prend au commit, en dernier (`plan-e3.md`, § 6.4). Sans effet hors d'une
   * transaction : le verrou tombe avec l'instruction.
   */
  private async lockInIdOrder(tickets: readonly TicketSnapshot[]): Promise<void> {
    if (tickets.length === 0) {
      return;
    }
    const ids = tickets.map(({ id }) => id);
    const legalEntityIds = [...new Set(tickets.map(({ legalEntityId }) => legalEntityId))];
    await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT "id" FROM "folie_event"."ticket"
       WHERE "id" = ANY(${ids}) AND "legal_entity_id" = ANY(${legalEntityIds})
       ORDER BY "id"
         FOR UPDATE`;
  }
}
