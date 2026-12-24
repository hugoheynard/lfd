import type { Prisma } from "../../../../platform/database/client/client.js";
import { localizedColumn, readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";
import {
  paymentColumns,
  readPayment,
  readTicketPricing,
  ticketPricingColumns,
} from "../../event/infrastructure/pricing-columns.js";
import { entryColumns, readEntryRules } from "../../event/infrastructure/entry-columns.js";
import { dayColumn, readDayColumn } from "../../shared/infrastructure/day-column.js";
import type { RecurringEventSnapshot } from "../domain/entities/recurring-event.js";
import type { DayMark } from "../domain/services/recurring-calendar.js";

/** Ce qu'il faut pour relire un rendez-vous entier. */
export const WITH_SETTINGS = {
  days: { orderBy: { day: "asc" } },
  themes: { orderBy: { position: "asc" } },
  ticketTypes: { where: { archivedAt: null }, orderBy: { position: "asc" } },
} satisfies Prisma.FolieEventRecurringEventInclude;

type RecurringRow = Prisma.FolieEventRecurringEventGetPayload<{ include: typeof WITH_SETTINGS }>;

export function toSnapshot(row: RecurringRow): RecurringEventSnapshot {
  const { id, legalEntityId, venueId, everyWeeks, startTime, version } = row;
  const { durationMinutes, doorsMinutesBefore, capacity, opensMinutesBefore } = row;
  return {
    id,
    legalEntityId,
    title: readLocalizedColumn(
      FOLIE_EVENT_LANGUAGES,
      row.title,
      "folie_event.recurring_event.title",
    ),
    venueId,
    startsOn: readDayColumn(row.startsOn),
    endsOn: readDayColumn(row.endsOn),
    everyWeeks,
    startTime,
    durationMinutes,
    doorsMinutesBefore,
    capacity,
    opensMinutesBefore,
    ...readEntryRules(row, "recurring_event"),
    needsSeatingPlan: row.needsSeatingPlan,
    sellsAfterStart: row.sellsAfterStart,
    ticketTypes: row.ticketTypes.map((type) => ({
      id: type.id,
      name: readLocalizedColumn(
        FOLIE_EVENT_LANGUAGES,
        type.name,
        "folie_event.recurring_ticket_type.name",
      ),
      priceCents: type.priceCents,
      quota: type.quota,
      maxPerOrder: type.maxPerOrder,
      salesOpenMinutesBefore: type.salesOpenMinutesBefore,
      salesCloseMinutesBefore: type.salesCloseMinutesBefore,
      ...readTicketPricing(type, "recurring_ticket_type"),
    })),
    payment: readPayment(row, "recurring_event"),
    rotation: row.themes.map(({ themeId }) => themeId),
    marks: row.days.map(({ day, added, skipped, themeId }) => ({
      day: readDayColumn(day),
      added,
      skipped,
      themeId,
    })),
    version,
  };
}

export function recurringColumns(recurring: RecurringEventSnapshot) {
  const { id, legalEntityId, venueId, title, startsOn, endsOn, ...rest } = recurring;
  const { everyWeeks, startTime, durationMinutes, doorsMinutesBefore, capacity } = rest;
  return {
    id,
    legalEntityId,
    venueId,
    title: localizedColumn(FOLIE_EVENT_LANGUAGES, title),
    startsOn: dayColumn(startsOn),
    endsOn: dayColumn(endsOn),
    everyWeeks,
    startTime,
    durationMinutes,
    doorsMinutesBefore,
    capacity,
    opensMinutesBefore: rest.opensMinutesBefore,
    ...entryColumns(rest),
    needsSeatingPlan: rest.needsSeatingPlan,
    sellsAfterStart: rest.sellsAfterStart,
    ...paymentColumns(rest.payment),
    version: rest.version,
  };
}

export function templateRows({ id: recurringEventId, ticketTypes }: RecurringEventSnapshot) {
  return ticketTypes.map(
    ({ name, vatRate, floorCents, ceilingCents, hidden, ...type }, position) => ({
      ...type,
      ...ticketPricingColumns({ vatRate, floorCents, ceilingCents, hidden }),
      recurringEventId,
      position,
      name: localizedColumn(FOLIE_EVENT_LANGUAGES, name),
    }),
  );
}

export function rotationRows({ id, legalEntityId, rotation }: RecurringEventSnapshot) {
  return rotation.map((themeId, position) => ({
    recurringEventId: id,
    legalEntityId,
    position,
    themeId,
  }));
}

export function sameMark(a: DayMark | undefined, b: DayMark): boolean {
  return a?.added === b.added && a.skipped === b.skipped && a.themeId === b.themeId;
}
