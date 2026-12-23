import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { SeatingSessions, type SeatingSession } from "../../channels/seating-sessions.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";

@Injectable()
export class PrismaSeatingSessions extends SeatingSessions {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(sessionId: string, legalEntityIds: readonly string[]): Promise<SeatingSession | null> {
    const row = await this.prisma.folieEventSession.findFirst({
      where: {
        id: sessionId,
        archivedAt: null,
        event: { legalEntityId: { in: [...legalEntityIds] } },
      },
      select: {
        startsAt: true,
        endsAt: true,
        event: {
          select: {
            title: true,
            venueId: true,
            ticketTypes: {
              select: { id: true, name: true, archivedAt: true },
              orderBy: [{ position: "asc" }, { id: "asc" }],
            },
          },
        },
      },
    });
    if (row === null) {
      return null;
    }
    const { startsAt, endsAt, event } = row;
    return {
      title: french(event.title, "folie_event.event.title"),
      startsAt,
      endsAt,
      venueId: event.venueId,
      ticketTypes: event.ticketTypes.map(({ id, name, archivedAt }) => ({
        id,
        name: french(name, "folie_event.ticket_type.name"),
        onSale: archivedAt === null,
      })),
    };
  }

  async endsOf(sessionIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    const rows = await this.prisma.folieEventSession.findMany({
      where: { id: { in: [...sessionIds] } },
      select: { id: true, endsAt: true },
    });
    return new Map(rows.map(({ id, endsAt }) => [id, endsAt]));
  }

  async startOf(sessionId: string): Promise<Date | null> {
    const row = await this.prisma.folieEventSession.findUnique({
      where: { id: sessionId },
      select: { startsAt: true },
    });
    return row?.startsAt ?? null;
  }
}

function french(value: unknown, field: string): string {
  return readLocalizedColumn(FOLIE_EVENT_LANGUAGES, value, field).fr;
}
