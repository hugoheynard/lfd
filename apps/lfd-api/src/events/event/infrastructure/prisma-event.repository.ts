import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { Event } from "../domain/entities/event.js";
import type { EventContactRecord, EventOrderTermsRecord } from "../domain/entities/event-state.js";
import type { EventOrder } from "../domain/entities/event-order.js";
import type { FunctionSheet } from "../domain/entities/function-sheet.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { upsertEventLines } from "./event-line-upsert.js";
import { eventOrderColumns } from "./event-order-row.mapper.js";
import { orderTermsColumns } from "./event-order-terms-row.mapper.js";
import { EVENT_INCLUDE, eventFromRow } from "./event-row.mapper.js";

/**
 * Adaptateur Prisma d'écriture des événements : l'agrégat ↔ `events.event`
 * et ses fiches, son client, ses commandes et leurs lignes. Rejoint l'unité de travail ambiante.
 */
@Injectable()
export class PrismaEventRepository extends EventRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /**
   * Sous le verrou de la ligne, que garde la transaction de l'appelant : un
   * déplacement et un ajout de commande simultanés se jugent l'un après l'autre.
   */
  async load(eventId: string): Promise<Event | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "events"."event" WHERE "id" = ${eventId} FOR UPDATE`;
    const row = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: EVENT_INCLUDE,
    });
    return row === null ? null : eventFromRow(row);
  }

  async save(event: Event): Promise<void> {
    const { start, end, isSingleDay } = event.period;
    const days = { eventDate: start.toUtcDate(), endDate: isSingleDay ? null : end.toUtcDate() };
    const purpose = { kind: event.purpose.kind, quoteId: event.purpose.quoteId };
    const organizer = { organizerId: event.organizer.id };
    const columns = {
      name: event.name.value,
      applications: [...event.applications.values],
      archivedAt: event.archivedAt,
      updatedAt: event.updatedAt,
    };
    await this.prisma.event.upsert({
      where: { id: event.id },
      create: {
        id: event.id,
        createdBy: event.createdBy,
        createdAt: event.createdAt,
        ...days,
        ...purpose,
        ...organizer,
        ...columns,
      },
      update: {
        ...columns,
        ...(event.isRescheduled ? days : {}),
        ...(event.isPurposeChanged ? purpose : {}),
        ...(event.organizer.isChanged ? organizer : {}),
      },
    });
    // Les retirées d'abord : une version neuve prend le rang de celle qu'elle
    // remplace, et l'unicité partielle du rang refuserait l'inverse.
    const retiredFirst = [...event.sheets].sort((a, b) => Number(a.isActive) - Number(b.isActive));
    for (const sheet of retiredFirst) {
      await this.saveSheet(event, sheet);
    }
    await this.saveCustomer(event);
    for (const order of event.changedOrders) {
      await this.saveOrder(event.id, order);
    }
    for (const order of event.relinedOrders) {
      await this.saveLines(order);
    }
  }

  /**
   * Le client enregistré ou le client sans compte, celui qu'un geste a changé.
   * L'autre s'efface dans la même transaction, pour de bon : ce sont des données
   * personnelles, et les noms gardés à côté diraient un client qui n'est plus.
   */
  private async saveCustomer(event: Event): Promise<void> {
    if (event.newOrderTerms !== null) {
      await this.saveOrderTerms(event.id, event.newOrderTerms);
    } else if (event.hasDroppedOrderTerms) {
      await this.prisma.eventOrderTerms.deleteMany({ where: { eventId: event.id } });
    }
    if (event.newContact !== null) {
      await this.saveContact(event.id, event.newContact);
    } else if (event.hasDroppedContact) {
      await this.prisma.eventContact.deleteMany({ where: { eventId: event.id } });
    }
  }

  private async saveContact(eventId: string, record: EventContactRecord): Promise<void> {
    const { contact, updatedBy, updatedAt } = record;
    const { name, phone, email } = contact;
    const columns = { name, phone, email, updatedBy, updatedAt };
    await this.prisma.eventContact.upsert({
      where: { eventId },
      create: { eventId, ...columns },
      update: columns,
    });
  }

  /** La révision et les seules lignes changées ; la commande ne se réécrit pas. */
  private async saveLines(order: EventOrder): Promise<void> {
    await this.prisma.eventOrder.update({
      where: { id: order.id },
      data: { linesRevision: order.lines.revision },
    });
    await upsertEventLines(
      this.prisma,
      order.id,
      order.lines.changed.map((line) => line.snapshot),
    );
  }

  private async saveOrder(eventId: string, order: EventOrder): Promise<void> {
    const { id, createdBy, createdAt } = order.snapshot;
    const columns = eventOrderColumns(order.snapshot);
    await this.prisma.eventOrder.upsert({
      where: { id },
      create: { id, eventId, createdBy, createdAt, ...columns },
      update: columns,
    });
  }

  /** Une ligne au plus par événement : la suivante remplace l'ensemble. */
  private async saveOrderTerms(eventId: string, record: EventOrderTermsRecord): Promise<void> {
    const columns = orderTermsColumns(record);
    await this.prisma.eventOrderTerms.upsert({
      where: { eventId },
      create: { eventId, ...columns },
      update: columns,
    });
  }

  /**
   * Une fiche neuve se crée ; une fiche connue ne change que par son retrait ou
   * son jour. Le premier jour de l'événement s'écrit nul : la fiche le suit.
   */
  private async saveSheet(event: Event, sheet: FunctionSheet): Promise<void> {
    const serviceDay = sheet.day.equals(event.period.start) ? null : sheet.day.toUtcDate();
    await this.prisma.functionSheet.upsert({
      where: { id: sheet.id },
      create: {
        id: sheet.id,
        eventId: event.id,
        fileName: sheet.fileName,
        storageKey: sheet.storageKey,
        contentType: sheet.contentType,
        sizeBytes: sheet.sizeBytes,
        position: sheet.position,
        serviceDay,
        uploadedBy: sheet.uploadedBy,
        uploadedAt: sheet.uploadedAt,
        archivedAt: sheet.archivedAt,
        replacesSheetId: sheet.replacesSheetId,
      },
      update: {
        archivedAt: sheet.archivedAt,
        ...(event.isSheetRedated(sheet.id) ? { serviceDay } : {}),
      },
    });
  }
}
