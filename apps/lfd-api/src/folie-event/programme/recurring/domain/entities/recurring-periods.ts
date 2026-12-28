import { addDays } from "@lfd/contracts";

import { daysBetween } from "../../../event/domain/value-objects/paris-moment.js";
import { InvalidRecurringSettingsError } from "../errors/recurring-errors.js";

/** Des jours qui se suivent, bornes comprises. */
export interface DayRange {
  readonly startsOn: string;
  readonly endsOn: string;
}

/**
 * **Quand il a lieu** : une ou plusieurs périodes, moins les exceptions. `startsOn` et
 * `endsOn` sont le premier et le dernier jour de l'ensemble.
 */
export interface Periods extends DayRange {
  /** Une au moins, dans l'ordre, sans chevauchement. */
  readonly periods: readonly DayRange[];
  readonly exceptions: readonly DayRange[];
}

const MAX_SPAN_DAYS = 366;
const MAX_PERIODS = 12;
const MAX_EXCEPTIONS = 60;

/** @throws {InvalidRecurringSettingsError} une période ou une exception impossible, nommée. */
export function checkedPeriods(
  periods: readonly DayRange[],
  exceptions: readonly DayRange[],
): Periods {
  const held = inOrder(periods, "La période");
  const [first, last] = [held[0], held.at(-1)];
  if (first === undefined || last === undefined || held.length > MAX_PERIODS) {
    throw new InvalidRecurringSettingsError(
      `Un événement récurrent a de 1 à ${String(MAX_PERIODS)} périodes.`,
    );
  }
  const crossed = held.find((period, i) => period.startsOn <= (held[i - 1]?.endsOn ?? ""));
  if (crossed !== undefined) {
    throw new InvalidRecurringSettingsError(
      `La période ${sayRange(crossed)} chevauche la précédente : réunissez-les, ou changez leurs dates.`,
    );
  }
  if (daysBetween(first.startsOn, last.endsOn) >= MAX_SPAN_DAYS) {
    throw new InvalidRecurringSettingsError(
      `Du premier au dernier jour, un événement récurrent dure ${String(MAX_SPAN_DAYS)} jours au plus : raccourcissez-le, puis créez-en un second pour la suite.`,
    );
  }
  if (exceptions.length > MAX_EXCEPTIONS) {
    throw new InvalidRecurringSettingsError(
      `Un événement récurrent a ${String(MAX_EXCEPTIONS)} exceptions au plus : réunissez les jours qui se suivent.`,
    );
  }
  return {
    startsOn: first.startsOn,
    endsOn: last.endsOn,
    periods: held,
    exceptions: inOrder(exceptions, "L'exception"),
  };
}

/** Le jour est-il dans une période, et dans aucune exception ? */
export function holdsDay({ periods, exceptions }: Omit<Periods, keyof DayRange>, day: string) {
  return periods.some(contains(day)) && !exceptions.some(contains(day));
}

/** Tous les jours tenus, dans l'ordre. */
export function heldDays(periods: Periods): readonly string[] {
  const days: string[] = [];
  for (let day = periods.startsOn; day <= periods.endsOn; day = addDays(day, 1)) {
    if (holdsDay(periods, day)) {
      days.push(day);
    }
  }
  return days;
}

/** « du 2026-12-19 au 2027-01-03 », ou « le 2027-01-01 ». */
export function sayRange({ startsOn, endsOn }: DayRange): string {
  return startsOn === endsOn ? `le ${startsOn}` : `du ${startsOn} au ${endsOn}`;
}

/** Le 30 février n'existe pas, et le décaler en silence tromperait. */
export function isCalendarDay(day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/u.test(day) && addDays(day, 0) === day;
}

function contains(day: string) {
  return ({ startsOn, endsOn }: DayRange): boolean => day >= startsOn && day <= endsOn;
}

function inOrder(ranges: readonly DayRange[], what: string): readonly DayRange[] {
  for (const { startsOn, endsOn } of ranges) {
    if (!isCalendarDay(startsOn) || !isCalendarDay(endsOn) || endsOn < startsOn) {
      throw new InvalidRecurringSettingsError(
        `${what} finit au plus tôt le jour où elle commence : vérifiez les deux dates.`,
      );
    }
  }
  return ranges
    .map(({ startsOn, endsOn }) => ({ startsOn, endsOn }))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn));
}
