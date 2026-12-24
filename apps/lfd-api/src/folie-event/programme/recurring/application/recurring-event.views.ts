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
import { plannedDays, type PlannedDay } from "../domain/services/recurring-calendar.js";

export function recurringSummaryView({
  recurring,
  venue,
}: RecurringEventRecord): FolieEventRecurringEventSummaryView {
  const { id, legalEntityId, title, startsOn, endsOn, everyWeeks, startTime, version } = recurring;
  return { id, legalEntityId, title, venue, startsOn, endsOn, everyWeeks, startTime, version };
}

export function recurringEventView(record: RecurringEventRecord): FolieEventRecurringEventView {
  const { durationMinutes, doorsMinutesBefore, capacity, opensMinutesBefore, ticketTypes } =
    record.recurring;
  return {
    ...recurringSummaryView(record),
    durationMinutes,
    doorsMinutesBefore,
    capacity,
    opensMinutesBefore,
    minimumAge: record.recurring.minimumAge,
    entryConditions: record.recurring.entryConditions,
    needsSeatingPlan: record.recurring.needsSeatingPlan,
    sellsAfterStart: record.recurring.sellsAfterStart,
    ticketTypes: ticketTypes.map(({ vatRate, ...type }) => ({
      ...type,
      vatRatePercent: vatRate?.percent ?? null,
    })),
    payment: paymentView(record.recurring.payment),
    rotation: record.recurring.rotation.flatMap((id) => record.themes.get(id) ?? []),
  };
}

export function recurringCalendarView(
  { recurring, themes }: RecurringEventRecord,
  dates: readonly EventRecord[],
  today: string,
): FolieEventRecurringCalendarView {
  const alive = dates.filter(({ event }) => event.archiveReason !== "out_of_period");
  const byDay = new Map(alive.map((record) => [record.event.origin?.day, record]));
  const planned = plannedDays(recurring, recurring.rotation, recurring.marks);
  const known = new Set(planned.map(({ day }) => day));
  const outside = alive.flatMap(({ event: { origin, status, themeId } }) =>
    origin === null || status === "archived" || known.has(origin.day)
      ? []
      : [{ day: origin.day, added: false, skipped: false, themeId, themeImposed: false }],
  );
  const dayView = ({
    day,
    added,
    skipped,
    themeId,
    themeImposed,
  }: PlannedDay): FolieEventCalendarDayView => {
    const date = byDay.get(day);
    const theme = themeId === null ? null : (themes.get(themeId) ?? date?.theme ?? null);
    return {
      day,
      added,
      skipped,
      past: day <= today,
      theme: theme === null ? null : { ...theme, chosenByHand: themeImposed },
      startTimeExists: startTimeExists(day, recurring.startTime),
      outOfPeriod: !known.has(day),
      date: date === undefined ? null : dateView(date, day),
    };
  };
  return {
    version: recurring.version,
    days: [...planned, ...outside].sort((a, b) => a.day.localeCompare(b.day)).map(dayView),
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
