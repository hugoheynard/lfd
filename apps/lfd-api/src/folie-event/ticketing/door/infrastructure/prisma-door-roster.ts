import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { DoorChanges, DoorCursor, DoorRoster, DoorScope } from "../domain/door-roster.js";
import { DoorChangesReader, DoorRosterReader } from "../domain/ports/door-roster.reader.js";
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

/** Les billets d'une séance pour la porte, et son curseur, dans un même instantané. */
@Injectable()
export class PrismaDoorRosterReader extends DoorRosterReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async rosterOf({ legalEntityId, sessionId }: DoorScope): Promise<DoorRoster> {
    const [counter, rows] = await this.prisma.$transaction(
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
      ],
      SNAPSHOT,
    );
    return { tickets: rows.map(doorTicketOf), cursor: counter?.rev ?? 0n };
  }
}

/** Les billets changés depuis un curseur, par ordre de numéro, dans un même instantané. */
@Injectable()
export class PrismaDoorChangesReader extends DoorChangesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async changesSince(
    { legalEntityId, sessionId }: DoorScope,
    since: DoorCursor,
    limit: number,
  ): Promise<DoorChanges> {
    const [counter, rows] = await this.prisma.$transaction(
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
      ],
      SNAPSHOT,
    );
    const page = rows.slice(0, limit);
    const complete = rows.length <= limit;
    const current = counter?.rev ?? 0n;
    const last = page.at(-1)?.doorRev;
    const cursor = complete || last === undefined ? (current > since ? current : since) : last;
    return { tickets: page.map(doorTicketOf), cursor, complete };
  }
}
