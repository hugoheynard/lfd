import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { WeekSessions, type WeekSession } from "../../channels/week-sessions.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";

/** Ce que la première page montre : tout, sauf ce qu'on a archivé. */
const SHOWN = ["draft", "published", "paused", "cancelled"] as const;

@Injectable()
export class PrismaWeekSessions extends WeekSessions {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async between(
    from: Date,
    to: Date,
    legalEntityIds: readonly string[],
  ): Promise<readonly WeekSession[]> {
    const rows = await this.prisma.folieEventSession.findMany({
      where: {
        startsAt: { gte: from, lt: to },
        archivedAt: null,
        event: { legalEntityId: { in: [...legalEntityIds] }, status: { in: [...SHOWN] } },
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        capacity: true,
        event: {
          select: {
            id: true,
            title: true,
            posterUrl: true,
            status: true,
            featured: true,
            soldOut: true,
            sellsAfterStart: true,
            venue: { select: { name: true } },
          },
        },
      },
    });
    return rows.flatMap(({ id, startsAt, endsAt, capacity, event }) =>
      event.status === "archived"
        ? []
        : [
            {
              sessionId: id,
              eventId: event.id,
              title: readLocalizedColumn(
                FOLIE_EVENT_LANGUAGES,
                event.title,
                "folie_event.event.title",
              ).fr,
              posterUrl: event.posterUrl,
              status: event.status,
              startsAt,
              endsAt,
              venueName: event.venue?.name ?? null,
              capacity,
              featured: event.featured,
              soldOut: event.soldOut,
              sellsAfterStart: event.sellsAfterStart,
            },
          ],
    );
  }
}
