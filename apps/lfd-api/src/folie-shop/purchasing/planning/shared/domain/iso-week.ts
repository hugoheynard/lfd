import { addDays, weekdayOf } from "@lfd/contracts";

const DAYS_IN_WEEK = 7;
/** Le jeudi d'une semaine ISO dit son année et son numéro. */
const THURSDAY_OFFSET = 3;
const MS_PER_DAY = 86_400_000;

/** Le lundi de la semaine ISO d'un jour de Paris. */
export function mondayOf(day: string): string {
  return addDays(day, -((weekdayOf(day) + DAYS_IN_WEEK - 1) % DAYS_IN_WEEK));
}

/** Le numéro ISO d'une semaine, de 1 à 53, dans l'année de son jeudi. */
export function isoWeekOf(monday: string): { readonly year: number; readonly week: number } {
  const thursday = addDays(monday, THURSDAY_OFFSET);
  const year = Number(thursday.slice(0, 4));
  const dayOfYear = daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday);
  return { year, week: Math.floor(dayOfYear / DAYS_IN_WEEK) + 1 };
}

/** Une semaine telle qu'on la lit : `2026-W53`. */
export function weekLabel(monday: string): string {
  const { year, week } = isoWeekOf(monday);
  return `${String(year)}-W${String(week).padStart(2, "0")}`;
}

/** Les lundis des `count` semaines finies avant `today`, de la plus ancienne à la plus récente. */
export function finishedWeeks(today: string, count: number): readonly string[] {
  return weeksFrom(addDays(mondayOf(today), -DAYS_IN_WEEK * count), count);
}

/** `count` lundis à partir de celui-ci. */
export function weeksFrom(monday: string, count: number): readonly string[] {
  return Array.from({ length: count }, (_, index) => addDays(monday, index * DAYS_IN_WEEK));
}

/** Les lundis des semaines qui touchent ces jours, bornes comprises ; vide si `from` dépasse `to`. */
export function weeksAcross(from: string, to: string): readonly string[] {
  if (from > to) {
    return [];
  }
  const first = mondayOf(from);
  return weeksFrom(first, Math.floor(daysBetween(first, to) / DAYS_IN_WEEK) + 1);
}

function daysBetween(from: string, to: string): number {
  return (utcOf(to) - utcOf(from)) / MS_PER_DAY;
}

function utcOf(day: string): number {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return Date.UTC(year, month - 1, date);
}
