import type { FolieEventDashboardView, FolieEventWeekSessionView } from '@lfd/backoffice-contracts';
import { addDays, instantToLocal } from '@lfd/contracts';

import { weekdayLabel } from './labels';

const WEEK_DAYS = 7;
const PERCENT = 100;

/** Les dates se lisent en `UTC` parce qu'un jour `AAAA-MM-JJ` n'a pas d'heure. */
const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: 'UTC' });
  return (day: string): string => formatter.format(new Date(`${day}T00:00:00Z`));
};
/** « 4 janvier » */
export const dayAndMonth = format({ day: 'numeric', month: 'long' });
const fullDay = format({ day: 'numeric', month: 'long', year: 'numeric' });

/** Une colonne du calendrier. */
export interface WeekDay {
  readonly day: string;
  /** « lundi » */
  readonly weekday: string;
  /** « 4 janvier » */
  readonly date: string;
  readonly today: boolean;
  readonly sessions: readonly FolieEventWeekSessionView[];
}

/** Du lundi au dimanche, les jours vides compris ; le serveur rend les séances par heure. */
export function daysOf({
  weekStartsOn,
  today,
  sessions,
}: FolieEventDashboardView): readonly WeekDay[] {
  return Array.from({ length: WEEK_DAYS }, (_, index) => {
    const day = addDays(weekStartsOn, index);
    return {
      day,
      weekday: weekdayLabel(day),
      date: dayAndMonth(day),
      today: day === today,
      sessions: sessions.filter((session) => session.day === day),
    };
  });
}

export function weekLabel(weekStartsOn: string): string {
  return `Du ${dayAndMonth(weekStartsOn)} au ${fullDay(addDays(weekStartsOn, WEEK_DAYS - 1))}`;
}

export function shiftedWeek(weekStartsOn: string, weeks: number): string {
  return addDays(weekStartsOn, weeks * WEEK_DAYS);
}

/** « 19:30 – 23:30 », à l'heure de Paris. */
export function hoursOfSession({ startsAt, endsAt }: FolieEventWeekSessionView): string {
  const time = (instant: string): string => instantToLocal(new Date(instant)).time;
  return `${time(startsAt)} – ${time(endsAt)}`;
}

/** « 34 % » ; `null` : aucune place à remplir. Au-delà de la jauge, plus de 100. */
export function fillingRate(taken: number, capacity: number): number | null {
  return capacity === 0 ? null : Math.round((taken * PERCENT) / capacity);
}

export type Trend = 'up' | 'down' | 'flat';

export interface Growth {
  readonly text: string;
  readonly trend: Trend;
}

/** « +12 % par rapport à la semaine d’avant, à la même heure. » */
export function growthOf(current: number, previous: number, sameHour: boolean): Growth {
  const before = `la semaine d’avant${sameHour ? ', à la même heure' : ''}.`;
  if (current === previous) {
    return { text: `Autant que ${before}`, trend: 'flat' };
  }
  // Depuis zéro, aucun pourcentage ne veut rien dire.
  if (previous === 0) {
    return { text: `Rien ${before}`, trend: 'up' };
  }
  const change = Math.round(((current - previous) * PERCENT) / previous);
  if (change === 0) {
    return { text: `À peu près autant que ${before}`, trend: 'flat' };
  }
  return {
    text: `${change > 0 ? '+' : '−'}${Math.abs(change)} % par rapport à ${before}`,
    trend: change > 0 ? 'up' : 'down',
  };
}
