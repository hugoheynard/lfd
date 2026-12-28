import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { CompanyNotManagedError } from "../../shared/domain/programme-errors.js";
import { dayColumn } from "../../shared/infrastructure/day-column.js";
import { RecurringEvent } from "../domain/entities/recurring-event.js";
import { occurrenceKey } from "../domain/services/recurring-calendar.js";
import { RecurringEventRepository } from "../domain/ports/recurring-event.repository.js";
import {
  recurringColumns,
  rotationRows,
  sameMark,
  slotRows,
  templateRows,
  toSnapshot,
  WITH_SETTINGS,
} from "./recurring-event.mapper.js";

/** `load` verrouille la ligne du rendez-vous : tous ses gestes passent un par un. */
@Injectable()
export class PrismaRecurringEventRepository extends RecurringEventRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string, scope: CompanyScope): Promise<RecurringEvent | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_event"."recurring_event" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieEventRecurringEvent.findFirst({
      where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
      include: WITH_SETTINGS,
    });
    return row === null ? null : RecurringEvent.rehydrate(toSnapshot(row));
  }

  async insert(recurring: RecurringEvent, scope: CompanyScope): Promise<void> {
    assertManaged(recurring, scope);
    const snapshot = recurring.toPersistence();
    await this.prisma.folieEventRecurringEvent.create({ data: recurringColumns(snapshot) });
    await this.prisma.folieEventRecurringSlot.createMany({ data: slotRows(snapshot) });
    await this.prisma.folieEventRecurringEventTheme.createMany({ data: rotationRows(snapshot) });
    await this.prisma.folieEventRecurringTicketType.createMany({ data: templateRows(snapshot) });
  }

  async savePlan(recurring: RecurringEvent, scope: CompanyScope, at: Date): Promise<void> {
    assertManaged(recurring, scope);
    const snapshot = recurring.toPersistence();
    const { id, legalEntityId, ...columns } = recurringColumns(snapshot);
    const where = { recurringEventId: id };
    await this.prisma.folieEventRecurringEvent.update({
      where: { id_legalEntityId: { id, legalEntityId } },
      data: columns,
    });
    await this.saveSlots(id, slotRows(snapshot), at);
    // La rotation n'est qu'un ordre, que rien ne cite : elle se réécrit. Le journal garde l'ancienne.
    await this.prisma.folieEventRecurringEventTheme.deleteMany({ where });
    await this.prisma.folieEventRecurringEventTheme.createMany({ data: rotationRows(snapshot) });
    const templates = templateRows(snapshot);
    await this.prisma.folieEventRecurringTicketType.updateMany({
      where: { ...where, archivedAt: null, id: { notIn: templates.map((row) => row.id) } },
      data: { archivedAt: at },
    });
    for (const { id: templateId, ...template } of templates) {
      await this.prisma.folieEventRecurringTicketType.upsert({
        where: { id: templateId },
        create: { id: templateId, ...template },
        update: template,
      });
    }
  }

  /**
   * Un créneau retiré s'archive : ses dates et ses jours notés le citent. Il lâche son
   * affiche : la médiathèque la croirait encore montrée.
   */
  private async saveSlots(
    recurringEventId: string,
    slots: ReturnType<typeof slotRows>,
    at: Date,
  ): Promise<void> {
    await this.prisma.folieEventRecurringSlot.updateMany({
      where: { recurringEventId, archivedAt: null, id: { notIn: slots.map(({ id }) => id) } },
      data: { archivedAt: at, posterUrl: null },
    });
    for (const { id, ...slot } of slots) {
      await this.prisma.folieEventRecurringSlot.upsert({
        where: { id },
        create: { id, ...slot },
        update: slot,
      });
    }
  }

  async saveCalendar(recurring: RecurringEvent, scope: CompanyScope): Promise<void> {
    assertManaged(recurring, scope);
    const { id, legalEntityId, marks, version } = recurring.toPersistence();
    await this.prisma.folieEventRecurringEvent.update({ where: { id }, data: { version } });
    const row = await this.prisma.folieEventRecurringEvent.findUnique({
      where: { id },
      include: WITH_SETTINGS,
    });
    const held = new Map(
      (row === null ? [] : toSnapshot(row).marks).map((mark) => [occurrenceKey(mark), mark]),
    );
    const changed = marks.filter((mark) => !sameMark(held.get(occurrenceKey(mark)), mark));
    for (const { slotId, day, ...mark } of changed) {
      await this.prisma.folieEventRecurringEventDay.upsert({
        where: { slotId_day: { slotId, day: dayColumn(day) } },
        create: { recurringEventId: id, slotId, legalEntityId, day: dayColumn(day), ...mark },
        update: mark,
      });
    }
  }
}

function assertManaged({ legalEntityId }: RecurringEvent, scope: CompanyScope): void {
  if (!scope.includes(legalEntityId)) {
    throw new CompanyNotManagedError();
  }
}
