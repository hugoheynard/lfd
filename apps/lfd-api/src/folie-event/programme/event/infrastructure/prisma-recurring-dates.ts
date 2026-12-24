import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { CompanyNotManagedError } from "../../shared/domain/programme-errors.js";
import { dayColumn } from "../../shared/infrastructure/day-column.js";
import type { DateOrigin } from "../domain/entities/event-origin.js";
import type { Event, EventSnapshot } from "../domain/entities/event.js";
import { DatesConflictError } from "../domain/errors/event-errors.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { RecurringDates } from "../domain/ports/recurring-dates.js";
import { birthColumns, eventColumns, sessionColumns, ticketTypeColumns } from "./event.mapper.js";
import { paymentColumns, ticketPricingColumns } from "./pricing-columns.js";

@Injectable()
export class PrismaRecurringDates extends RecurringDates {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventRepository,
  ) {
    super();
  }

  async load(
    recurringEventId: string,
    { slotId, day }: Pick<DateOrigin, "slotId" | "day">,
    scope: CompanyScope,
  ): Promise<Event | null> {
    const row = await this.prisma.folieEventEvent.findFirst({
      where: {
        recurringEventId,
        originSlotId: slotId,
        originDay: dayColumn(day),
        legalEntityId: { in: [...scope.legalEntityIds] },
      },
      select: { id: true },
    });
    return row === null ? null : this.events.load(row.id, scope);
  }

  async loadAll(recurringEventId: string, scope: CompanyScope): Promise<readonly Event[]> {
    const rows = await this.prisma.folieEventEvent.findMany({
      where: { recurringEventId, legalEntityId: { in: [...scope.legalEntityIds] } },
      select: { id: true },
    });
    return rows.length === 0
      ? []
      : this.events.loadAll(
          rows.map(({ id }) => id),
          scope,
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

  async saveAll(events: readonly Event[], scope: CompanyScope, at: Date): Promise<void> {
    if (events.length === 0) {
      return;
    }
    const rows = events.map((event) => event.toPersistence());
    const ids = rows.map(({ id }) => id);
    const companies = [...scope.legalEntityIds];
    if (rows.some(({ legalEntityId }) => !scope.includes(legalEntityId))) {
      throw new CompanyNotManagedError();
    }
    const payload = rows.map((row) => ({ ...row, ...paymentColumns(row.payment) }));
    await this.prisma.$executeRaw`
      UPDATE "folie_event"."event" e
      SET "title" = d."title", "text" = d."text", "poster_url" = d."posterUrl",
          "opens_at" = d."opensAt", "venue_id" = d."venueId", "theme_id" = d."themeId",
          "minimum_age" = d."minimumAge", "entry_conditions" = d."entryConditions",
          "needs_seating_plan" = d."needsSeatingPlan",
          "sells_after_start" = d."sellsAfterStart",
          "status" = d."status"::"folie_event"."event_status",
          "archive_reason" = d."archiveReason"::"folie_event"."archive_reason",
          "vat_rate_percent" = d."vatRatePercent", "hold_minutes" = d."holdMinutes",
          "late_payment_policy" = d."latePaymentPolicy", "payment_methods" = d."paymentMethods",
          "card_account" = d."cardAccount",
          "version" = d."version"
      FROM jsonb_to_recordset(${JSON.stringify(payload)}::jsonb) AS d(
        "id" text, "title" jsonb, "text" jsonb, "posterUrl" text, "opensAt" timestamptz,
        "venueId" text, "themeId" text, "minimumAge" int, "entryConditions" jsonb,
        "needsSeatingPlan" boolean, "sellsAfterStart" boolean, "status" text, "archiveReason" text,
        "vatRatePercent" numeric, "holdMinutes" int, "latePaymentPolicy" text,
        "paymentMethods" text[], "cardAccount" text, "version" int)
      WHERE e."id" = d."id" AND e."legal_entity_id" = ANY(${companies})`;
    await this.saveLines(rows, ids, at);
  }

  private async saveLines(
    rows: readonly EventSnapshot[],
    eventIds: readonly string[],
    at: Date,
  ): Promise<void> {
    const sessions = rows.flatMap(({ id: eventId, sessions: lines }) =>
      lines.map((line) => ({ ...line, eventId })),
    );
    const ticketTypes = rows.flatMap(({ id: eventId, ticketTypes: lines }) =>
      lines.map((line, position) => ({
        ...line,
        ...ticketPricingColumns(line),
        eventId,
        position,
      })),
    );
    const gone = (lines: readonly { readonly id: string }[]) => ({
      where: {
        eventId: { in: [...eventIds] },
        archivedAt: null,
        id: { notIn: lines.map(({ id }) => id) },
      },
      data: { archivedAt: at },
    });
    await this.prisma.folieEventSession.updateMany(gone(sessions));
    await this.prisma.folieEventTicketType.updateMany(gone(ticketTypes));
    await this.prisma.$executeRaw`
      INSERT INTO "folie_event"."session" ("id", "event_id", "doors_at", "starts_at", "ends_at", "capacity")
      SELECT d."id", d."eventId", d."doorsAt", d."startsAt", d."endsAt", d."capacity"
      FROM jsonb_to_recordset(${JSON.stringify(sessions)}::jsonb) AS d(
        "id" text, "eventId" text, "doorsAt" timestamptz, "startsAt" timestamptz,
        "endsAt" timestamptz, "capacity" int)
      ON CONFLICT ("id") DO UPDATE
      SET "doors_at" = EXCLUDED."doors_at", "starts_at" = EXCLUDED."starts_at",
          "ends_at" = EXCLUDED."ends_at", "capacity" = EXCLUDED."capacity"`;
    await this.prisma.$executeRaw`
      INSERT INTO "folie_event"."ticket_type" ("id", "event_id", "position", "name", "price_cents",
        "quota", "max_per_order", "sales_open_at", "sales_close_at", "vat_rate_percent",
        "floor_cents", "ceiling_cents", "hidden", "template_id")
      SELECT d."id", d."eventId", d."position", d."name", d."priceCents", d."quota",
             d."maxPerOrder", d."salesOpenAt", d."salesCloseAt", d."vatRatePercent",
             d."floorCents", d."ceilingCents", d."hidden", d."templateId"
      FROM jsonb_to_recordset(${JSON.stringify(ticketTypes)}::jsonb) AS d(
        "id" text, "eventId" text, "position" int, "name" jsonb, "priceCents" int, "quota" int,
        "maxPerOrder" int, "salesOpenAt" timestamptz, "salesCloseAt" timestamptz,
        "vatRatePercent" numeric, "floorCents" int, "ceilingCents" int, "hidden" boolean,
        "templateId" text)
      ON CONFLICT ("id") DO UPDATE
      SET "position" = EXCLUDED."position", "name" = EXCLUDED."name",
          "price_cents" = EXCLUDED."price_cents", "quota" = EXCLUDED."quota",
          "max_per_order" = EXCLUDED."max_per_order",
          "sales_open_at" = EXCLUDED."sales_open_at", "sales_close_at" = EXCLUDED."sales_close_at",
          "vat_rate_percent" = EXCLUDED."vat_rate_percent", "floor_cents" = EXCLUDED."floor_cents",
          "ceiling_cents" = EXCLUDED."ceiling_cents", "hidden" = EXCLUDED."hidden",
          "template_id" = EXCLUDED."template_id"`;
  }
}
