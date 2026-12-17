import { instantToLocal } from "@lfd/contracts";

import type { EventStatus } from "../../event/domain/entities/event-lifecycle.js";
import type { EventRecord, NamedChoice } from "../../event/domain/ports/event.reader.js";
import type { RecurringSettings } from "../domain/entities/recurring-settings.js";
import type { RecurringEventRecord } from "../domain/ports/recurring-event.reader.js";
import { startTimeExists } from "../domain/services/date-content.js";
import { plannedDays, type PlannedDay } from "../domain/services/recurring-calendar.js";

/** Les rendez-vous tels que `/folie-event/admin/recurring-events` les rend. */
export interface RecurringEventSummaryView extends Pick<
  RecurringSettings,
  "title" | "startsOn" | "endsOn" | "everyWeeks" | "startTime"
> {
  readonly id: string;
  readonly legalEntityId: string;
  readonly venue: NamedChoice;
  readonly version: number;
}

export interface RecurringEventView extends RecurringEventSummaryView, RecurringSettings {
  readonly rotation: readonly NamedChoice[];
}

/** La date créée pour un jour, telle que le calendrier la montre. */
export interface CalendarDateView {
  readonly id: string;
  readonly number: string;
  readonly status: EventStatus;
  readonly version: number;
  /** Le rendez-vous ne la réécrit plus sans qu'on le demande. */
  readonly handEdited: boolean;
  readonly theme: NamedChoice | null;
  /** Le jour de sa première séance, s'il n'est plus celui du calendrier. */
  readonly movedTo: string | null;
}

export interface CalendarDayView {
  readonly day: string;
  readonly added: boolean;
  readonly skipped: boolean;
  /** Aujourd'hui compris : le calendrier ne s'y change plus. */
  readonly past: boolean;
  /** Le thème prévu ; celui de la date peut différer si elle a été retouchée. */
  readonly theme: (NamedChoice & { readonly chosenByHand: boolean }) | null;
  /** `false` : la nuit du passage à l'heure d'été. Ce jour est à sauter. */
  readonly startTimeExists: boolean;
  /** Le rendez-vous a changé depuis : ce jour n'y est plus, sa date reste visible. */
  readonly outOfPeriod: boolean;
  /** `null` : pas encore préparée, ou sortie puis revenue, et à préparer de nouveau. */
  readonly date: CalendarDateView | null;
}

export interface RecurringCalendarView {
  readonly version: number;
  readonly days: readonly CalendarDayView[];
}

export function recurringSummaryView({
  recurring,
  venue,
}: RecurringEventRecord): RecurringEventSummaryView {
  const { id, legalEntityId, title, startsOn, endsOn, everyWeeks, startTime, version } = recurring;
  return { id, legalEntityId, title, venue, startsOn, endsOn, everyWeeks, startTime, version };
}

export function recurringEventView(record: RecurringEventRecord): RecurringEventView {
  const { durationMinutes, doorsMinutesBefore, capacity, opensMinutesBefore, ticketTypes } =
    record.recurring;
  return {
    ...recurringSummaryView(record),
    durationMinutes,
    doorsMinutesBefore,
    capacity,
    opensMinutesBefore,
    ticketTypes,
    rotation: record.recurring.rotation.flatMap((id) => record.themes.get(id) ?? []),
  };
}

export function recurringCalendarView(
  { recurring, themes }: RecurringEventRecord,
  dates: readonly EventRecord[],
  today: string,
): RecurringCalendarView {
  const alive = dates.filter(({ event }) => event.archiveReason !== "out_of_period");
  const byDay = new Map(alive.map((record) => [record.event.origin?.day, record]));
  const planned = plannedDays(recurring, recurring.rotation, recurring.marks);
  const known = new Set(planned.map(({ day }) => day));
  const outside = alive.flatMap(({ event: { origin, status, themeId } }) =>
    origin === null || status === "archived" || known.has(origin.day)
      ? []
      : [{ day: origin.day, added: false, skipped: false, themeId, themeImposed: false }],
  );
  const dayView = ({ day, added, skipped, themeId, themeImposed }: PlannedDay): CalendarDayView => {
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

function dateView({ event, theme }: EventRecord, day: string): CalendarDateView {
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
