import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { EventReader, type EventFilters, type EventRecord } from "../domain/ports/event.reader.js";
import { toSnapshot, WITH_PARTS, type EventWithParts } from "./event.mapper.js";

const CHOICE = { id: true, name: true, status: true } as const;
export const WITH_CHOICES = {
  ...WITH_PARTS,
  venue: { select: { ...CHOICE, maxAttendance: true } },
  theme: { select: CHOICE },
} satisfies Prisma.FolieEventEventInclude;

interface ChoiceRow {
  readonly id: string;
  readonly name: string;
  readonly status: "active" | "archived";
}
type RecordRow = EventWithParts & {
  readonly venue: (ChoiceRow & { readonly maxAttendance: number }) | null;
  readonly theme: ChoiceRow | null;
};

@Injectable()
export class PrismaEventReader extends EventReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(filters: EventFilters, scope: CompanyScope): Promise<readonly EventRecord[]> {
    const rows = await this.prisma.folieEventEvent.findMany({
      where: whereOf(filters, scope),
      include: WITH_CHOICES,
    });
    return rows.map(toRecord).sort(byFirstSession);
  }

  async datesOf(recurringEventId: string, scope: CompanyScope): Promise<readonly EventRecord[]> {
    const rows = await this.prisma.folieEventEvent.findMany({
      where: { recurringEventId, legalEntityId: { in: [...scope.legalEntityIds] } },
      include: WITH_CHOICES,
      orderBy: { originDay: "asc" },
    });
    return rows.map(toRecord);
  }

  async one(id: string, scope: CompanyScope): Promise<EventRecord | null> {
    const row = await this.prisma.folieEventEvent.findFirst({
      where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
      include: WITH_CHOICES,
    });
    return row === null ? null : toRecord(row);
  }
}

function whereOf(filters: EventFilters, scope: CompanyScope): Prisma.FolieEventEventWhereInput {
  const { legalEntityId, status, number, recurringEventId, from, until } = filters;
  const companies = scope.legalEntityIds.filter(
    (id) => legalEntityId === undefined || id === legalEntityId,
  );
  const startsAt = {
    ...(from === undefined ? {} : { gte: from }),
    ...(until === undefined ? {} : { lt: until }),
  };
  return {
    legalEntityId: { in: companies },
    status: status ?? { not: "archived" },
    ...(number === undefined ? {} : { number }),
    ...(recurringEventId === undefined ? {} : { recurringEventId }),
    ...(from === undefined && until === undefined
      ? {}
      : { sessions: { some: { archivedAt: null, startsAt } } }),
  };
}

export function toRecord(row: RecordRow): EventRecord {
  const { venue, theme } = row;
  return {
    event: toSnapshot(row),
    venue: venue === null ? null : { ...choice(venue), maxAttendance: venue.maxAttendance },
    theme: theme === null ? null : choice(theme),
  };
}

function choice({ id, name, status }: ChoiceRow) {
  return { id, name, archived: status === "archived" };
}

function byFirstSession(a: EventRecord, b: EventRecord): number {
  const start = ({ event }: EventRecord) => event.sessions[0]?.startsAt.getTime() ?? 0;
  return start(a) - start(b) || a.event.number.localeCompare(b.event.number);
}
