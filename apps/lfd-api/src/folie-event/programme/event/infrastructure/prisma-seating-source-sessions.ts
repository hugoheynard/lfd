import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import {
  SeatingSourceSessions,
  type SeatingSourceSession,
} from "../../channels/seating-source-sessions.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";

const SESSION_COLUMNS = {
  id: true,
  startsAt: true,
  rescheduledFrom: true,
  event: { select: { title: true, legalEntityId: true, recurringEventId: true } },
} as const;

interface SessionRow {
  readonly id: string;
  readonly startsAt: Date;
  readonly event: { readonly title: unknown };
}

@Injectable()
export class PrismaSeatingSourceSessions extends SeatingSourceSessions {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(sessionId: string): Promise<readonly SeatingSourceSession[]> {
    const session = await this.prisma.folieEventSession.findUnique({
      where: { id: sessionId },
      select: SESSION_COLUMNS,
    });
    if (session === null) {
      return [];
    }
    const { legalEntityId, recurringEventId } = session.event;
    const replaced = await this.replacedBy(session.rescheduledFrom, legalEntityId);
    const others =
      recurringEventId === null
        ? []
        : await this.prisma.folieEventSession.findMany({
            where: {
              id: { not: sessionId },
              archivedAt: null,
              event: { recurringEventId, legalEntityId },
            },
            select: SESSION_COLUMNS,
          });
    const away = ({ startsAt }: SessionRow) =>
      Math.abs(startsAt.getTime() - session.startsAt.getTime());
    return [
      ...replaced.map((row) => sourceOf(row, true)),
      ...[...others].sort((a, b) => away(a) - away(b)).map((row) => sourceOf(row, false)),
    ];
  }

  /** De report en report, la plus récente d'abord ; une séance ne se remplace pas elle-même. */
  private async replacedBy(
    from: string | null,
    legalEntityId: string,
  ): Promise<readonly SessionRow[]> {
    const rows: SessionRow[] = [];
    for (let id = from; id !== null;) {
      const row: (SessionRow & { readonly rescheduledFrom: string | null }) | null =
        await this.prisma.folieEventSession.findFirst({
          where: { id, event: { legalEntityId } },
          select: SESSION_COLUMNS,
        });
      if (row === null) {
        break;
      }
      rows.push(row);
      id = row.rescheduledFrom;
    }
    return rows;
  }
}

function sourceOf({ id, startsAt, event }: SessionRow, replaced: boolean): SeatingSourceSession {
  const { fr } = readLocalizedColumn(FOLIE_EVENT_LANGUAGES, event.title, "folie_event.event.title");
  return { id, startsAt, title: fr, replaced };
}
