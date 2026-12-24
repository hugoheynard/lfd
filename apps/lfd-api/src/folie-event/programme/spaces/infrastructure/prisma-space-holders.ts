import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";
import type { SpaceHolder } from "../domain/entities/space-choice.js";
import {
  SpaceHolders,
  type HeldSpaces,
  type OverlappingSession,
} from "../domain/ports/space-holders.js";

interface OverlapRow {
  readonly eventId: string;
  readonly title: unknown;
  readonly startsAt: Date;
}

@Injectable()
export class PrismaSpaceHolders extends SpaceHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(
    holders: readonly SpaceHolder[],
    legalEntityIds: readonly string[],
  ): Promise<readonly HeldSpaces[]> {
    const companies = { legalEntityId: { in: [...legalEntityIds] } };
    const idsOf = (type: SpaceHolder["type"]) =>
      holders.filter((holder) => holder.type === type).map(({ id }) => id);
    const [eventIds, recurringIds] = [idsOf("event"), idsOf("recurring_event")];
    const events =
      eventIds.length === 0
        ? []
        : await this.prisma.folieEventEvent.findMany({
            where: { id: { in: eventIds }, ...companies },
            select: {
              id: true,
              number: true,
              legalEntityId: true,
              title: true,
              venueId: true,
              venue: { select: { maxAttendance: true } },
              recurringEventId: true,
            },
          });
    const recurring =
      recurringIds.length === 0
        ? []
        : await this.prisma.folieEventRecurringEvent.findMany({
            where: { id: { in: recurringIds }, ...companies },
            select: {
              id: true,
              legalEntityId: true,
              title: true,
              venueId: true,
              venue: { select: { maxAttendance: true } },
            },
          });
    const followed = events.flatMap(({ recurringEventId }) => recurringEventId ?? []);
    const choices = await this.prisma.folieEventSpaceChoice.findMany({
      where: {
        ...companies,
        OR: [
          { holderType: "event", holderId: { in: events.map(({ id }) => id) } },
          {
            holderType: "recurring_event",
            holderId: { in: [...followed, ...recurring.map(({ id }) => id)] },
          },
        ],
      },
    });
    const choiceOf = (type: SpaceHolder["type"], id: string | null) =>
      choices.find((row) => row.holderType === type && row.holderId === id);
    const chosen = (row: ReturnType<typeof choiceOf>) =>
      row?.chosen === true ? row.spaceIds : null;
    return [
      ...events.map((event) => ({
        holder: { type: "event" as const, id: event.id },
        legalEntityId: event.legalEntityId,
        title: french(event.title, "folie_event.event.title"),
        number: event.number,
        venueId: event.venueId,
        venueMaxAttendance: event.venue?.maxAttendance ?? null,
        recurringEventId: event.recurringEventId,
        own: chosen(choiceOf("event", event.id)),
        recurring: chosen(choiceOf("recurring_event", event.recurringEventId)),
        version: choiceOf("event", event.id)?.version ?? 0,
      })),
      ...recurring.map((event) => ({
        holder: { type: "recurring_event" as const, id: event.id },
        legalEntityId: event.legalEntityId,
        title: french(event.title, "folie_event.recurring_event.title"),
        number: null,
        venueId: event.venueId,
        venueMaxAttendance: event.venue.maxAttendance,
        recurringEventId: null,
        own: chosen(choiceOf("recurring_event", event.id)),
        recurring: null,
        version: choiceOf("recurring_event", event.id)?.version ?? 0,
      })),
    ];
  }

  async overlapping(
    eventId: string,
    legalEntityIds: readonly string[],
  ): Promise<readonly OverlappingSession[]> {
    const rows = await this.prisma.$queryRaw<readonly OverlapRow[]>`
      SELECT DISTINCT other."id" AS "eventId", other."title", theirs."starts_at" AS "startsAt"
        FROM "folie_event"."event" mine
        JOIN "folie_event"."session" ours
          ON ours."event_id" = mine."id" AND ours."archived_at" IS NULL
        JOIN "folie_event"."event" other
          ON other."venue_id" = mine."venue_id" AND other."legal_entity_id" = mine."legal_entity_id"
         AND other."id" <> mine."id"
         AND other."status" NOT IN ('cancelled', 'archived')
        JOIN "folie_event"."session" theirs
          ON theirs."event_id" = other."id" AND theirs."archived_at" IS NULL
         AND theirs."starts_at" < ours."ends_at" AND theirs."ends_at" > ours."starts_at"
       WHERE mine."id" = ${eventId} AND mine."legal_entity_id" = ANY(${[...legalEntityIds]}::text[])
       ORDER BY theirs."starts_at", other."id"`;
    return rows.map(({ title, ...row }) => ({
      ...row,
      title: french(title, "folie_event.event.title"),
    }));
  }
}

function french(value: unknown, field: string): string {
  return readLocalizedColumn(FOLIE_EVENT_LANGUAGES, value, field).fr;
}
