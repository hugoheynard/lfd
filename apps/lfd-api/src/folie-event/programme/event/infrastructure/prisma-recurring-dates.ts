import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { CompanyNotManagedError } from "../../shared/domain/programme-errors.js";
import { dayColumn, readDayColumn } from "../../shared/infrastructure/day-column.js";
import type { Event } from "../domain/entities/event.js";
import { DatesConflictError } from "../domain/errors/event-errors.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { RecurringDates } from "../domain/ports/recurring-dates.js";
import { birthColumns, eventColumns, sessionColumns, ticketTypeColumns } from "./event.mapper.js";

@Injectable()
export class PrismaRecurringDates extends RecurringDates {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventRepository,
  ) {
    super();
  }

  async load(recurringEventId: string, day: string, scope: CompanyScope): Promise<Event | null> {
    const row = await this.prisma.folieEventEvent.findFirst({
      where: {
        recurringEventId,
        originDay: dayColumn(day),
        legalEntityId: { in: [...scope.legalEntityIds] },
      },
      select: { id: true },
    });
    return row === null ? null : this.events.load(row.id, scope);
  }

  async preparedDays(recurringEventId: string, scope: CompanyScope): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.folieEventEvent.findMany({
      where: { recurringEventId, legalEntityId: { in: [...scope.legalEntityIds] } },
      select: { originDay: true },
    });
    return new Set(
      rows.flatMap(({ originDay }) => (originDay === null ? [] : [readDayColumn(originDay)])),
    );
  }

  async insertAll(events: readonly Event[], scope: CompanyScope): Promise<void> {
    const rows = events.map((event) => event.toPersistence());
    if (rows.some(({ legalEntityId }) => !scope.includes(legalEntityId))) {
      throw new CompanyNotManagedError();
    }
    await this.prisma.folieEventEvent.createMany({
      data: rows.map((row) => ({ ...birthColumns(row), ...eventColumns(row) })),
    });
    try {
      await this.prisma.folieEventEventSlug.createMany({
        data: rows.map(({ id, slug }) => ({ slug, eventId: id, isCurrent: true })),
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new DatesConflictError();
      }
      throw error;
    }
    await this.prisma.folieEventSession.createMany({
      data: rows.flatMap(({ id: eventId, sessions }) =>
        sessions.map(sessionColumns).map(({ id, columns }) => ({ id, eventId, ...columns })),
      ),
    });
    await this.prisma.folieEventTicketType.createMany({
      data: rows.flatMap(({ id: eventId, ticketTypes }) =>
        ticketTypes.map(ticketTypeColumns).map(({ id, columns }) => ({ id, eventId, ...columns })),
      ),
    });
  }
}
