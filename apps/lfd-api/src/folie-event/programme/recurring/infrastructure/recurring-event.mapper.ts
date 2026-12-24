import { Prisma } from "../../../../platform/database/client/client.js";
import {
  CorruptedRecordError,
  readStringMapColumn,
} from "../../../../platform/database/json-columns.js";
import { localizedColumn, readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_EVENT_LANGUAGES, type LocalizedText } from "../../shared/domain/localized-text.js";
import {
  paymentColumns,
  readPayment,
  readTicketPricing,
  ticketPricingColumns,
} from "../../event/infrastructure/pricing-columns.js";
import { entryColumns, readEntryRules } from "../../event/infrastructure/entry-columns.js";
import { dayColumn, readDayColumn } from "../../shared/infrastructure/day-column.js";
import type { DayRange } from "../domain/entities/recurring-periods.js";
import type { RecurringEventSnapshot } from "../domain/entities/recurring-event.js";
import type { DayMark } from "../domain/services/recurring-calendar.js";

/** Ce qu'il faut pour relire un rendez-vous entier. */
export const WITH_SETTINGS = {
  days: { orderBy: { day: "asc" } },
  slots: {
    where: { archivedAt: null },
    orderBy: { position: "asc" },
    include: { themes: { orderBy: { position: "asc" } } },
  },
  ticketTypes: { where: { archivedAt: null }, orderBy: { position: "asc" } },
} satisfies Prisma.FolieEventRecurringEventInclude;

type RecurringRow = Prisma.FolieEventRecurringEventGetPayload<{ include: typeof WITH_SETTINGS }>;

export function toSnapshot(row: RecurringRow): RecurringEventSnapshot {
  const { id, legalEntityId, venueId, everyWeeks, opensMinutesBefore, version } = row;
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
    periods: readRanges(row.periods, "periods"),
    exceptions: readRanges(row.exceptions, "exceptions"),
    everyWeeks,
    slots: row.slots.map((slot) => ({
      id: slot.id,
      weekdays: slot.weekdays,
      startTime: slot.startTime,
      durationMinutes: slot.durationMinutes,
      doorsMinutesBefore: slot.doorsMinutesBefore,
      capacity: slot.capacity,
      title: readLook(slot.title, "recurring_slot.title"),
      posterUrl: slot.posterUrl,
      text: readLook(slot.text, "recurring_slot.text"),
      rotation: slot.themes.map(({ themeId }) => themeId),
    })),
    opensMinutesBefore,
    posterUrl: row.posterUrl,
    text: readLook(row.text, "recurring_event.text"),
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
    marks: row.days.map(({ slotId, day, added, skipped, themeId }) => ({
      slotId,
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
  return {
    id,
    legalEntityId,
    venueId,
    title: localizedColumn(FOLIE_EVENT_LANGUAGES, title),
    startsOn: dayColumn(startsOn),
    endsOn: dayColumn(endsOn),
    periods: rangesColumn(rest.periods),
    exceptions: rangesColumn(rest.exceptions),
    everyWeeks: rest.everyWeeks,
    opensMinutesBefore: rest.opensMinutesBefore,
    posterUrl: rest.posterUrl,
    text: lookColumn(rest.text),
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

export function slotRows({ id, legalEntityId, slots }: RecurringEventSnapshot) {
  return slots.map(({ rotation: _rotation, weekdays, title, text, ...slot }, position) => ({
    ...slot,
    title: lookColumn(title),
    text: lookColumn(text),
    weekdays: [...weekdays],
    recurringEventId: id,
    legalEntityId,
    position,
  }));
}

export function rotationRows({ id, legalEntityId, slots }: RecurringEventSnapshot) {
  return slots.flatMap(({ id: slotId, rotation }) =>
    rotation.map((themeId, position) => ({
      recurringEventId: id,
      slotId,
      legalEntityId,
      position,
      themeId,
    })),
  );
}

export function sameMark(a: DayMark | undefined, b: DayMark): boolean {
  return a?.added === b.added && a.skipped === b.skipped && a.themeId === b.themeId;
}

function readLook(value: unknown, column: string): LocalizedText | null {
  return value === null
    ? null
    : readLocalizedColumn(FOLIE_EVENT_LANGUAGES, value, `folie_event.${column}`);
}

function lookColumn(text: LocalizedText | null) {
  return text === null ? Prisma.DbNull : localizedColumn(FOLIE_EVENT_LANGUAGES, text);
}

function readRanges(value: unknown, column: string): readonly DayRange[] {
  const field = `folie_event.recurring_event.${column}`;
  if (!Array.isArray(value)) {
    throw new CorruptedRecordError(field);
  }
  return value.map((range: unknown) => {
    const { startsOn, endsOn } = readStringMapColumn(range, field);
    if (startsOn === undefined || endsOn === undefined) {
      throw new CorruptedRecordError(field);
    }
    return { startsOn, endsOn };
  });
}

function rangesColumn(ranges: readonly DayRange[]) {
  return ranges.map(({ startsOn, endsOn }) => ({ startsOn, endsOn }));
}
