import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import {
  EventSearch,
  type EventCriteria,
  type EventListView,
  type EventPage,
} from "../domain/ports/event-search.js";
import { toRecord, WITH_CHOICES } from "./prisma-event.reader.js";

interface PlacedId {
  readonly id: string;
  /** La séance qui le range ; `null` : il n'en a pas. */
  readonly at: Date | null;
}

const NOT_OVER = Prisma.sql`("placed"."next" IS NOT NULL OR "placed"."last" IS NULL)`;
const OVER = Prisma.sql`("placed"."next" IS NULL AND "placed"."last" IS NOT NULL)`;

const VIEWS: Readonly<Record<EventListView, Prisma.Sql>> = {
  upcoming: Prisma.sql`"event"."status" <> 'archived' AND ${NOT_OVER}`,
  draft: Prisma.sql`"event"."status" = 'draft'`,
  published: Prisma.sql`"event"."status" = 'published' AND ${NOT_OVER}`,
  paused: Prisma.sql`"event"."status" = 'paused' AND ${NOT_OVER}`,
  past: Prisma.sql`"event"."status" IN ('published', 'paused') AND ${OVER}`,
  cancelled: Prisma.sql`"event"."status" = 'cancelled'`,
  archived: Prisma.sql`"event"."status" = 'archived'`,
};
const BACKWARDS: ReadonlySet<EventListView> = new Set(["past", "cancelled", "archived"]);

/** Sans séance, un événement se range avant toute date. */
const RANK = Prisma.sql`COALESCE("placed"."next", "placed"."last", '-infinity'::timestamptz)`;

/** La page se choisit en SQL — Prisma ne range pas par la séance d'un autre — puis se lit entière. */
@Injectable()
export class PrismaEventSearch extends EventSearch {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async page(
    criteria: EventCriteria,
    now: Date,
    size: number,
    scope: CompanyScope,
  ): Promise<EventPage> {
    // Une de plus que la page : elle dit s'il y a une suite.
    const found = await this.placed(criteria, now, size + 1, scope);
    const shown = found.slice(0, size);
    const rows = await this.prisma.folieEventEvent.findMany({
      where: {
        id: { in: shown.map(({ id }) => id) },
        legalEntityId: { in: [...scope.legalEntityIds] },
      },
      include: WITH_CHOICES,
    });
    const byId = new Map(rows.map((row) => [row.id, toRecord(row)]));
    return {
      records: shown.flatMap(({ id }) => byId.get(id) ?? []),
      next: found.length > size ? (shown.at(-1) ?? null) : null,
    };
  }

  private placed(
    criteria: EventCriteria,
    now: Date,
    take: number,
    scope: CompanyScope,
  ): Promise<readonly PlacedId[]> {
    const order = BACKWARDS.has(criteria.view) ? Prisma.sql`DESC` : Prisma.sql`ASC`;
    return this.prisma.$queryRaw<readonly PlacedId[]>`
      SELECT "event"."id", COALESCE("placed"."next", "placed"."last") AS "at"
      FROM "folie_event"."event" AS "event"
      LEFT JOIN "folie_event"."venue" AS "venue" ON "venue"."id" = "event"."venue_id"
      LEFT JOIN "folie_event"."theme" AS "theme" ON "theme"."id" = "event"."theme_id"
      LEFT JOIN "folie_event"."recurring_event" AS "recurring"
        ON "recurring"."id" = "event"."recurring_event_id"
      CROSS JOIN LATERAL (
        SELECT MIN("starts_at") FILTER (WHERE "ends_at" > ${now}) AS "next",
               MAX("starts_at") AS "last"
        FROM "folie_event"."session"
        WHERE "event_id" = "event"."id" AND "archived_at" IS NULL
      ) AS "placed"
      WHERE ${Prisma.join(conditions(criteria, scope), " AND ")}
      ORDER BY ${RANK} ${order}, "event"."id" ${order}
      LIMIT ${take}`;
  }
}

function conditions(criteria: EventCriteria, scope: CompanyScope): Prisma.Sql[] {
  const { view, legalEntityId, recurringEventId, text, after } = criteria;
  const wheres = [
    Prisma.sql`"event"."legal_entity_id" = ANY(${[...scope.legalEntityIds]})`,
    Prisma.sql`(${VIEWS[view]})`,
  ];
  if (legalEntityId !== undefined) {
    wheres.push(Prisma.sql`"event"."legal_entity_id" = ${legalEntityId}`);
  }
  if (recurringEventId !== undefined) {
    wheres.push(Prisma.sql`"event"."recurring_event_id" = ${recurringEventId}`);
  }
  if (after !== undefined) {
    const beyond = BACKWARDS.has(view) ? Prisma.sql`<` : Prisma.sql`>`;
    wheres.push(
      Prisma.sql`(${RANK}, "event"."id") ${beyond} (COALESCE(${after.at}::timestamptz, '-infinity'::timestamptz), ${after.id})`,
    );
  }
  return [
    ...wheres,
    ...wordsOf(text).map((word) => Prisma.sql`POSITION(${word} IN ${HAYSTACK}) > 0`),
  ];
}

/** Sans majuscules ni accents : « fondance » trouve « Fondancé ». */
const HAYSTACK = Prisma.sql`REGEXP_REPLACE(NORMALIZE(LOWER(CONCAT_WS(' ',
  "event"."title"->>'fr', "event"."title"->>'en', "event"."number",
  "venue"."name", "theme"."name", "recurring"."title"->>'fr')), NFD), '[\\u0300-\\u036f]', '', 'g')`;

function wordsOf(text = ""): readonly string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .split(/\s+/u)
    .filter((word) => word !== "");
}
