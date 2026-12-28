import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import {
  DoorSessions,
  type DoorSession,
  type DoorSessionStatus,
} from "../../channels/door-sessions.js";
import { EventAttendances } from "../../spaces/application/event-attendances.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";

@Injectable()
export class PrismaDoorSessions extends DoorSessions {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attendances: EventAttendances,
  ) {
    super();
  }

  async of(sessionId: string, legalEntityIds: readonly string[]): Promise<DoorSession | null> {
    const row = await this.prisma.folieEventSession.findFirst({
      where: {
        id: sessionId,
        archivedAt: null,
        event: { legalEntityId: { in: [...legalEntityIds] } },
      },
      select: {
        id: true,
        doorsAt: true,
        startsAt: true,
        endsAt: true,
        event: {
          select: {
            id: true,
            legalEntityId: true,
            title: true,
            status: true,
            venue: { select: { id: true, maxAttendance: true } },
          },
        },
      },
    });
    if (row === null) {
      return null;
    }
    const { event } = row;
    return {
      sessionId: row.id,
      eventId: event.id,
      legalEntityId: event.legalEntityId,
      title: readLocalizedColumn(FOLIE_EVENT_LANGUAGES, event.title, "folie_event.event.title"),
      status: doorStatus(event.status),
      doorsAt: row.doorsAt,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      maxAttendance:
        event.venue === null ? null : (await this.attendances.of(event, event.venue)).max,
    };
  }
}

function doorStatus(status: string): DoorSessionStatus {
  return status === "published" || status === "paused" ? status : "closed";
}
