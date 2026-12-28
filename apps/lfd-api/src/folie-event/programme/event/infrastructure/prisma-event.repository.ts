import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { CompanyNotManagedError } from "../../shared/domain/programme-errors.js";
import { Event, type EventSnapshot } from "../domain/entities/event.js";
import { EventSlugTakenError } from "../domain/errors/event-errors.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import {
  birthColumns,
  eventColumns,
  priceStepRows,
  standingColumns,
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
    const [event] = await this.loadAll([id], scope);
    return event ?? null;
  }

  async loadAll(ids: readonly string[], scope: CompanyScope): Promise<readonly Event[]> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_event"."event" WHERE "id" = ANY(${[...ids]}) ORDER BY "id" FOR UPDATE`;
    const rows = await this.prisma.folieEventEvent.findMany({
      where: { id: { in: [...ids] }, legalEntityId: { in: [...scope.legalEntityIds] } },
      include: WITH_PARTS,
      orderBy: { id: "asc" },
    });
    return rows.map((row) => Event.rehydrate(toSnapshot(row)));
  }

  /** Une écriture par état distinct : des brouillons préparés ensemble partent en une seule. */
  async saveStandings(events: readonly Event[], scope: CompanyScope): Promise<void> {
    const groups = new Map<string, EventSnapshot[]>();
    for (const snapshot of events.map((event) => event.toPersistence())) {
      const key = JSON.stringify(standingColumns(snapshot));
      groups.set(key, [...(groups.get(key) ?? []), snapshot]);
    }
    for (const [first, ...others] of groups.values()) {
      if (first !== undefined) {
        await this.prisma.folieEventEvent.updateMany({
          where: {
            id: { in: [first, ...others].map(({ id }) => id) },
            legalEntityId: { in: [...scope.legalEntityIds] },
          },
          data: standingColumns(first),
        });
      }
    }
  }

  async save(event: Event, scope: CompanyScope, at: Date): Promise<void> {
    const snapshot = event.toPersistence();
    const { id, legalEntityId, origin } = snapshot;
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
        data: { ...birthColumns(snapshot), ...columns },
      });
    }
    if (origin?.handEdited === true) {
      // La première retouche fait foi : une date déjà notée garde la sienne.
      await this.prisma.folieEventEvent.updateMany({
        where: { id, handEditedAt: null },
        data: { handEditedAt: at },
      });
    }
    await this.saveSlug(snapshot);
    await this.saveSessions(snapshot, at);
    await this.saveTicketTypes(snapshot, at);
    await this.savePriceSteps(snapshot, at);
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

  /** Une marche retirée de l'échelle est archivée : une garde peut encore la citer. */
  private async savePriceSteps(
    { id: eventId, ticketTypes }: EventSnapshot,
    at: Date,
  ): Promise<void> {
    const rows = ticketTypes.flatMap(priceStepRows);
    const held = await this.prisma.folieEventTicketTypePriceStep.findMany({
      where: { ticketType: { eventId }, archivedAt: null },
      select: { id: true },
    });
    const known = new Set(held.map((row) => row.id));
    await this.prisma.folieEventTicketTypePriceStep.updateMany({
      where: {
        ticketType: { eventId },
        archivedAt: null,
        id: { notIn: rows.map(({ id }) => id) },
      },
      data: { archivedAt: at },
    });
    await this.prisma.folieEventTicketTypePriceStep.createMany({
      data: rows.filter(({ id }) => !known.has(id)),
    });
    for (const { id, ...columns } of rows.filter((row) => known.has(row.id))) {
      await this.prisma.folieEventTicketTypePriceStep.update({ where: { id }, data: columns });
    }
  }
}
