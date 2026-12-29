import type { EventSummaryView } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EventReader, type EventRecord, type EventWindow } from "../domain/ports/event.reader.js";
import { EventDate } from "../domain/value-objects/event-date.js";
import { eventOrderViewFromRow } from "./event-order-row.mapper.js";
import { eventKindFrom } from "./event-row.mapper.js";
import { orderTermsStateFromRow } from "./event-order-terms-row.mapper.js";

/** Une fiche, une commande ou une ligne retirée ne se montre ni ne se compte. */
const IN_FORCE = { archivedAt: null } as const;

/** Une ligne de la table, telle que la base la rend. */
interface SummaryRow {
  readonly id: string;
  readonly name: string;
  readonly eventDate: Date;
  readonly endDate: Date | null;
  readonly applications: readonly string[];
  readonly _count: { readonly functionSheets: number; readonly orders: number };
}

/** Adaptateur Prisma de lecture des événements. */
@Injectable()
export class PrismaEventReader extends EventReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(window: EventWindow, today: string): Promise<readonly EventSummaryView[]> {
    const from = window.from === null ? null : EventDate.fromString(window.from).toUtcDate();
    const to = window.to === null ? null : EventDate.fromString(window.to).toUtcDate();
    const pivot = EventDate.fromString(today).toUtcDate();
    const select = {
      id: true,
      name: true,
      eventDate: true,
      endDate: true,
      applications: true,
      _count: { select: { functionSheets: { where: IN_FORCE }, orders: { where: IN_FORCE } } },
    } as const;
    // Un événement est « à venir » jusqu'à son dernier jour compris, et la
    // fenêtre retient celui dont un jour au moins y tombe.
    const startsBy = to === null ? {} : { eventDate: { lte: to } };
    const [upcoming, past] = await Promise.all([
      this.prisma.event.findMany({
        where: { archivedAt: null, ...startsBy, OR: endsWithin({ gte: maxDate(from, pivot) }) },
        select,
        orderBy: [{ eventDate: "asc" }, { id: "asc" }],
      }),
      this.prisma.event.findMany({
        where: {
          archivedAt: null,
          ...startsBy,
          OR: endsWithin({ lt: pivot, ...(from === null ? {} : { gte: from }) }),
        },
        select,
        orderBy: [{ eventDate: "desc" }, { id: "asc" }],
      }),
    ]);
    return [...upcoming, ...past].map(toSummary);
  }

  async nameOfEventQuoted(quoteId: string): Promise<string | null> {
    const row = await this.prisma.event.findUnique({
      where: { quoteId },
      select: { name: true },
    });
    return row?.name ?? null;
  }

  async detail(eventId: string): Promise<EventRecord | null> {
    const row = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: {
        functionSheets: { where: IN_FORCE, orderBy: { position: "asc" } },
        orderTerms: true,
        organizer: { select: { id: true, name: true } },
        contact: { select: { name: true, phone: true, email: true } },
        orders: {
          where: IN_FORCE,
          include: {
            lines: {
              where: IN_FORCE,
              orderBy: { position: "asc" },
              include: { supplier: { select: { name: true } } },
            },
            purchaseOrders: {
              include: { supplier: { select: { name: true } } },
              orderBy: [{ supplierId: "asc" }, { version: "desc" }],
            },
            supplyOrders: {
              include: { purchaseOrder: { select: { version: true } } },
              orderBy: [{ placedAt: "desc" }, { id: "desc" }],
              take: 1,
            },
          },
          orderBy: [
            { serviceDay: "asc" },
            { serviceTime: { sort: "asc", nulls: "last" } },
            { id: "asc" },
          ],
        },
      },
    });
    if (row === null) {
      return null;
    }
    const date = EventDate.fromUtcDate(row.eventDate).value;
    const setting = {
      eventName: row.name,
      contact: row.contact,
      companyName: row.orderTerms?.companyName ?? null,
      organizerName: row.organizer?.name ?? null,
    };
    return {
      id: row.id,
      name: row.name,
      date,
      endDate: dayOr(row.endDate, date),
      applications: row.applications,
      archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
      functionSheets: row.functionSheets.map((sheet) => ({
        id: sheet.id,
        fileName: sheet.fileName,
        day: dayOr(sheet.serviceDay, date),
        sizeBytes: sheet.sizeBytes,
        uploadedBy: sheet.uploadedBy,
        uploadedAt: sheet.uploadedAt.toISOString(),
      })),
      kind: eventKindFrom(row.kind),
      organizer: row.organizer,
      quoteId: row.quoteId,
      orderTerms: row.orderTerms === null ? null : orderTermsStateFromRow(row.orderTerms),
      contact: row.contact,
      orders: row.orders.map((order) => eventOrderViewFromRow(order, setting)),
    };
  }
}

/** Sur le dernier jour : `end_date`, ou `event_date` quand elle est nulle. */
function endsWithin(range: { readonly gte?: Date; readonly lt?: Date }) {
  return [{ endDate: range }, { endDate: null, eventDate: range }];
}

function dayOr(stored: Date | null, fallback: string): string {
  return stored === null ? fallback : EventDate.fromUtcDate(stored).value;
}

function maxDate(a: Date | null, b: Date): Date {
  return a !== null && a.getTime() > b.getTime() ? a : b;
}

function toSummary(row: SummaryRow): EventSummaryView {
  const date = EventDate.fromUtcDate(row.eventDate).value;
  return {
    id: row.id,
    name: row.name,
    date,
    endDate: dayOr(row.endDate, date),
    applications: row.applications,
    functionSheetCount: row._count.functionSheets,
    orderCount: row._count.orders,
  };
}
