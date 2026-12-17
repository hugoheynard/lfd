import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { CompanyNotManagedError } from "../../shared/domain/programme-errors.js";
import { Event, type EventSnapshot } from "../domain/entities/event.js";
import { EventSlugTakenError } from "../domain/errors/event-errors.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import {
  eventColumns,
  sessionColumns,
  ticketTypeColumns,
  toSnapshot,
  WITH_PARTS,
} from "./event.mapper.js";

/**
 * `load` verrouille la ligne de l'événement : ses séances et ses tarifs ne
 * s'écrivent que par lui, donc sous ce verrou. Rien ne se supprime.
 */
@Injectable()
export class PrismaEventRepository extends EventRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string, scope: CompanyScope): Promise<Event | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_event"."event" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieEventEvent.findFirst({
      where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
      include: WITH_PARTS,
    });
    return row === null ? null : Event.rehydrate(toSnapshot(row));
  }

  async save(event: Event, scope: CompanyScope, at: Date): Promise<void> {
    const snapshot = event.toPersistence();
    const { id, number, legalEntityId } = snapshot;
    if (!scope.includes(legalEntityId)) {
      throw new CompanyNotManagedError();
    }
    const columns = eventColumns(snapshot);
    const changed = await this.prisma.folieEventEvent.updateMany({
      where: { id, legalEntityId: { in: [...scope.legalEntityIds] } },
      data: columns,
    });
    if (changed.count === 0) {
      await this.prisma.folieEventEvent.create({
        data: { id, number, legalEntityId, ...columns },
      });
    }
    await this.saveSlug(snapshot);
    await this.saveSessions(snapshot, at);
    await this.saveTicketTypes(snapshot, at);
  }

  /** Une adresse donnée reste à son événement ; il peut reprendre une de ses anciennes. */
  private async saveSlug({ id, slug }: EventSnapshot): Promise<void> {
    const held = await this.prisma.folieEventEventSlug.findMany({ where: { eventId: id } });
    const mine = held.find((row) => row.slug === slug);
    if (mine?.isCurrent === true) {
      return;
    }
    await this.prisma.folieEventEventSlug.updateMany({
      where: { eventId: id, isCurrent: true },
      data: { isCurrent: false },
    });
    if (mine !== undefined) {
      await this.prisma.folieEventEventSlug.update({ where: { slug }, data: { isCurrent: true } });
      return;
    }
    try {
      await this.prisma.folieEventEventSlug.create({
        data: { slug, eventId: id, isCurrent: true },
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new EventSlugTakenError(slug);
      }
      throw error;
    }
  }

  private async saveSessions({ id: eventId, sessions }: EventSnapshot, at: Date): Promise<void> {
    const lines = sessions.map(sessionColumns);
    const held = await this.prisma.folieEventSession.findMany({
      where: { eventId, archivedAt: null },
      select: { id: true },
    });
    const known = new Set(held.map((row) => row.id));
    await this.prisma.folieEventSession.updateMany({
      where: { eventId, archivedAt: null, id: { notIn: lines.map(({ id }) => id) } },
      data: { archivedAt: at },
    });
    await this.prisma.folieEventSession.createMany({
      data: lines
        .filter(({ id }) => !known.has(id))
        .map(({ id, columns }) => ({ id, eventId, ...columns })),
    });
    for (const { id, columns } of lines.filter((line) => known.has(line.id))) {
      await this.prisma.folieEventSession.update({ where: { id }, data: columns });
    }
  }

  private async saveTicketTypes(
    { id: eventId, ticketTypes }: EventSnapshot,
    at: Date,
  ): Promise<void> {
    const lines = ticketTypes.map(ticketTypeColumns);
    const held = await this.prisma.folieEventTicketType.findMany({
      where: { eventId, archivedAt: null },
      select: { id: true },
    });
    const known = new Set(held.map((row) => row.id));
    await this.prisma.folieEventTicketType.updateMany({
      where: { eventId, archivedAt: null, id: { notIn: lines.map(({ id }) => id) } },
      data: { archivedAt: at },
    });
    await this.prisma.folieEventTicketType.createMany({
      data: lines
        .filter(({ id }) => !known.has(id))
        .map(({ id, columns }) => ({ id, eventId, ...columns })),
    });
    for (const { id, columns } of lines.filter((line) => known.has(line.id))) {
      await this.prisma.folieEventTicketType.update({ where: { id }, data: columns });
    }
  }
}
