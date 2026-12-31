import { searchBy } from "@lfd/contracts/text-search";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { DoorScope, DoorTicket } from "../domain/door-roster.js";
import { DoorTicketSearch } from "../domain/ports/door-ticket-search.js";
import { doorEntryTimes, enteredIds } from "./prisma-door-entry-times.js";
import { DOOR_TICKET_COLUMNS, doorTicketOf } from "./door-ticket.mapper.js";

/** Le code exact (en majuscules) ou une partie du nom — l'acheteur ou la personne attribuée —, par le moteur commun ; jamais l'e-mail. */
@Injectable()
export class PrismaDoorTicketSearch extends DoorTicketSearch {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async search(scope: DoorScope, text: string, limit: number): Promise<readonly DoorTicket[]> {
    const { legalEntityId, sessionId } = scope;
    const rows = await this.prisma.folieEventTicket.findMany({
      where: {
        sessionId,
        legalEntityId,
        OR: [{ code: text.toUpperCase() }, { id: { in: await this.idsNamed(scope, text, limit) } }],
      },
      select: DOOR_TICKET_COLUMNS,
      orderBy: [{ holderName: "asc" }, { id: "asc" }],
      take: limit,
    });
    const times = await doorEntryTimes(this.prisma, scope, enteredIds(rows));
    return rows.map((row) => doorTicketOf(row, times));
  }

  /** Les noms d'UNE séance, jugés en mémoire : la salle les borne, et la base ne tolère pas de faute. */
  private async idsNamed(
    { legalEntityId, sessionId }: DoorScope,
    text: string,
    limit: number,
  ): Promise<string[]> {
    const named = await this.prisma.folieEventTicket.findMany({
      where: { sessionId, legalEntityId },
      select: { id: true, holderName: true, attendeeName: true },
      orderBy: [{ holderName: "asc" }, { id: "asc" }],
    });
    return searchBy(named, text, (ticket) => [ticket.holderName, ticket.attendeeName])
      .slice(0, limit)
      .map(({ id }) => id);
  }
}
