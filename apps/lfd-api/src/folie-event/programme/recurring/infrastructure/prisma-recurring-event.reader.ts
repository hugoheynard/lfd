import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import type { NamedChoice } from "../../event/domain/ports/event.reader.js";
import {
  RecurringEventReader,
  type RecurringEventRecord,
} from "../domain/ports/recurring-event.reader.js";
import { toSnapshot, WITH_SETTINGS } from "./recurring-event.mapper.js";

const CHOICE = { select: { id: true, name: true, status: true } } as const;
const WITH_NAMES = {
  ...WITH_SETTINGS,
  venue: CHOICE,
  days: { ...WITH_SETTINGS.days, include: { theme: CHOICE } },
  slots: {
    ...WITH_SETTINGS.slots,
    include: { themes: { orderBy: { position: "asc" }, include: { theme: CHOICE } } },
  },
} satisfies Prisma.FolieEventRecurringEventInclude;

type NamedRow = Prisma.FolieEventRecurringEventGetPayload<{ include: typeof WITH_NAMES }>;

@Injectable()
export class PrismaRecurringEventReader extends RecurringEventReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(
    { legalEntityId }: { readonly legalEntityId?: string | undefined },
    scope: CompanyScope,
  ): Promise<readonly RecurringEventRecord[]> {
    const companies = scope.legalEntityIds.filter(
      (id) => legalEntityId === undefined || id === legalEntityId,
    );
    const rows = await this.prisma.folieEventRecurringEvent.findMany({
      where: { legalEntityId: { in: companies } },
      include: WITH_NAMES,
      orderBy: [{ startsOn: "desc" }, { id: "asc" }],
    });
    return rows.map(toRecord);
  }

  async one(id: string, scope: CompanyScope): Promise<RecurringEventRecord | null> {
    const row = await this.prisma.folieEventRecurringEvent.findFirst({
      where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
      include: WITH_NAMES,
    });
    return row === null ? null : toRecord(row);
  }
}

function toRecord(row: NamedRow): RecurringEventRecord {
  const cited = [...row.slots.flatMap((slot) => slot.themes), ...row.days];
  const themes = cited.flatMap(({ theme }) => theme ?? []);
  return {
    recurring: toSnapshot(row),
    venue: named(row.venue),
    themes: new Map(themes.map((theme) => [theme.id, named(theme)])),
  };
}

function named({ id, name, status }: NamedRow["venue"]): NamedChoice {
  return { id, name, archived: status === "archived" };
}
