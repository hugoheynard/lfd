import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { NO_PRESENCE } from "../domain/door-presence.js";
import type { DoorChanges, DoorCursor, DoorRoster, DoorScope } from "../domain/door-roster.js";
import { DoorChangesReader, DoorRosterReader } from "../domain/ports/door-roster.reader.js";
import { doorPassageChangeOf } from "./door-passage.mapper.js";
import { doorEntryTimes, enteredIds } from "./prisma-door-entry-times.js";
import { DOOR_TICKET_COLUMNS, doorTicketOf } from "./door-ticket.mapper.js";

/**
 * Un instantané unique (`REPEATABLE READ`) pour les billets et le curseur : un
 * numéro visible garantit que tous les numéros inférieurs le sont aussi, car
 * le déclencheur différé prend la ligne du curseur au commit et la tient
 * jusqu'à sa fin (`plan-e3.md`,
 * § 6.4). Lus en deux instantanés, un changement commité entre les deux
 * serait couvert par le curseur sans avoir été lu.
 */
const SNAPSHOT = { isolationLevel: "RepeatableRead" } as const;

/** Les billets d'une séance pour la porte, son compteur et son curseur, dans un même instantané. */
@Injectable()
export class PrismaDoorRosterReader extends DoorRosterReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async rosterOf(scope: DoorScope): Promise<DoorRoster> {
    const { legalEntityId, sessionId } = scope;
    const [counter, rows, presence] = await this.prisma.$transaction(
      [
        this.prisma.folieEventDoorSessionRev.findFirst({
          where: { sessionId, legalEntityId },
          select: { rev: true },
        }),
        this.prisma.folieEventTicket.findMany({
          where: { sessionId, legalEntityId },
          select: DOOR_TICKET_COLUMNS,
          orderBy: { id: "asc" },
        }),
        this.prisma.folieEventDoorPresence.findFirst({
          where: { sessionId, legalEntityId },
          select: { ticketEntries: true, walkIns: true, exits: true },
        }),
      ],
      SNAPSHOT,
    );
    const times = await doorEntryTimes(this.prisma, scope);
    return {
      tickets: rows.map((row) => doorTicketOf(row, times)),
      presence: presence ?? NO_PRESENCE,
      cursor: counter?.rev ?? 0n,
    };
  }
}

/**
 * Les billets et les passages changés depuis un curseur, par ordre de numéro,
 * dans un même instantané. Les deux suites se lisent chacune jusqu'à une page
 * et un de plus, puis se fondent : la page garde les plus petits numéros.
 */
@Injectable()
export class PrismaDoorChangesReader extends DoorChangesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async changesSince(scope: DoorScope, since: DoorCursor, limit: number): Promise<DoorChanges> {
    const { legalEntityId, sessionId } = scope;
    const [counter, tickets, passages] = await this.prisma.$transaction(
      [
        this.prisma.folieEventDoorSessionRev.findFirst({
          where: { sessionId, legalEntityId },
          select: { rev: true },
        }),
        this.prisma.folieEventTicket.findMany({
          where: { sessionId, legalEntityId, doorRev: { gt: since } },
          select: DOOR_TICKET_COLUMNS,
          orderBy: { doorRev: "asc" },
          take: limit + 1,
        }),
        this.prisma.folieEventDoorPassage.findMany({
          where: { sessionId, legalEntityId, rev: { gt: since } },
          orderBy: { rev: "asc" },
          take: limit + 1,
        }),
      ],
      SNAPSHOT,
    );
    const merged = [
      ...tickets.map((row) => ({ rev: row.doorRev, ticket: row, passage: null })),
      ...passages.map((row) => ({ rev: row.rev, ticket: null, passage: row })),
    ].sort((a, b) => (a.rev < b.rev ? -1 : a.rev > b.rev ? 1 : 0));
    const page = merged.slice(0, limit);
    const complete = merged.length <= limit;
    const current = counter?.rev ?? 0n;
    const last = page.at(-1)?.rev;
    const cursor = complete || last === undefined ? (current > since ? current : since) : last;
    const read = page.flatMap(({ ticket }) => (ticket === null ? [] : [ticket]));
    const times = await doorEntryTimes(this.prisma, scope, enteredIds(read));
    return {
      tickets: read.map((row) => doorTicketOf(row, times)),
      passages: page.flatMap(({ passage }) =>
        passage === null ? [] : [doorPassageChangeOf(passage)],
      ),
      cursor,
      complete,
    };
  }
}
