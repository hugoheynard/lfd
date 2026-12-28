import type {
  FolieEventCalendarDateView,
  FolieEventCalendarDayView,
  FolieEventRecurringCalendarView,
  FolieEventRecurringEventSummaryView,
  FolieEventRecurringEventView,
} from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";

import { paymentView } from "../../event/application/event.views.js";
import type { EventRecord } from "../../event/domain/ports/event.reader.js";
import type { RecurringEventRecord } from "../domain/ports/recurring-event.reader.js";
import { startTimeExists } from "../domain/services/date-content.js";
import {
  occurrenceKey,
  plannedDays,
  type PlannedDay,
} from "../domain/services/recurring-calendar.js";

export function recurringSummaryView({
  recurring,
  venue,
  themes,
}: RecurringEventRecord): FolieEventRecurringEventSummaryView {
  const { id, legalEntityId, title, startsOn, endsOn, everyWeeks, version } = recurring;
  const { periods, exceptions, opensMinutesBefore } = recurring;
  const period = { startsOn, endsOn, periods, exceptions, everyWeeks, opensMinutesBefore };
  const slots = recurring.slots.map(({ rotation, ...slot }) => ({
    ...slot,
    rotation: rotation.flatMap((themeId) => themes.get(themeId) ?? []),
  }));
  return { id, legalEntityId, title, venue, ...period, slots, version };
}

export function recurringEventView(record: RecurringEventRecord): FolieEventRecurringEventView {
  const { ticketTypes } = record.recurring;
  return {
    ...recurringSummaryView(record),
    posterUrl: record.recurring.posterUrl,
    text: record.recurring.text,
    minimumAge: record.recurring.minimumAge,
    entryConditions: record.recurring.entryConditions,
    needsSeatingPlan: record.recurring.needsSeatingPlan,
    sellsAfterStart: record.recurring.sellsAfterStart,
    ticketTypes: ticketTypes.map(({ vatRate, ...type }) => ({
      ...type,
      vatRatePercent: vatRate?.percent ?? null,
    })),
    payment: paymentView(record.recurring.payment),
  };
}

export function recurringCalendarView(
  { recurring, themes }: RecurringEventRecord,
  dates: readonly EventRecord[],
  today: string,
): FolieEventRecurringCalendarView {
  const alive = dates.filter(({ event }) => event.archiveReason !== "out_of_period");
  const byOccurrence = new Map(
    alive.flatMap((record) => {
      const { origin } = record.event;
      return origin === null ? [] : [[occurrenceKey(origin), record] as const];
    }),
  );
  const planned = plannedDays(recurring, recurring.slots, recurring.marks);
  const known = new Set(planned.map(occurrenceKey));
  const outside = alive.flatMap(({ event: { origin, status, themeId, sessions } }) => {
    if (origin === null || status === "archived" || known.has(occurrenceKey(origin))) {
      return [];
    }
    // Son créneau a pu être retiré : l'heure est celle de sa séance.
    const [first] = sessions;
    const startTime = first === undefined ? "" : instantToLocal(first.startsAt).time;
    const { slotId, day } = origin;
    const none = { added: false, skipped: false, themeImposed: false };
    return [{ slotId, day, startTime, themeId, ...none }];
  });
  const dayView = (at: PlannedDay): FolieEventCalendarDayView => {
    const { slotId, day, startTime, added, skipped, themeId, themeImposed } = at;
    const date = byOccurrence.get(occurrenceKey(at));
    const theme = themeId === null ? null : (themes.get(themeId) ?? date?.theme ?? null);
    return {
      slotId,
      day,
      startTime,
      added,
      skipped,
      past: day <= today,
      theme: theme === null ? null : { ...theme, chosenByHand: themeImposed },
      startTimeExists: startTime === "" || startTimeExists(day, startTime),
      outOfPeriod: !known.has(occurrenceKey(at)),
      date: date === undefined ? null : dateView(date, day),
    };
  };
  return {
    version: recurring.version,
    days: [...planned, ...outside]
      .sort((a, b) => a.day.localeCompare(b.day) || a.startTime.localeCompare(b.startTime))
      .map(dayView),
  };
}

function dateView({ event, theme }: EventRecord, day: string): FolieEventCalendarDateView {
  const [first] = event.sessions;
  const actual = first === undefined ? day : instantToLocal(first.startsAt).day;
  return {
    id: event.id,
    number: event.number,
    status: event.status,
    version: event.version,
    handEdited: event.origin?.handEdited ?? false,
    theme,
    movedTo: actual === day ? null : actual,
  };
}
