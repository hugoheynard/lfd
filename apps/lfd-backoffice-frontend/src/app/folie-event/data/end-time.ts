import { addDays, addMinutes, instantToLocal, localToInstant, minutesOfDay } from '@lfd/contracts';

import { durationLabel } from './amounts';

const MINUTES_A_DAY = 24 * 60;
const MINUTE_MS = 60_000;

/** De quand à quand, comme on le dit : « 22:00 → 03:00 ». Une fin qui ne suit pas le début est le lendemain. */
export interface Hours {
  readonly startTime: string;
  readonly endTime: string;
  /** Des jours entiers en plus : 0, sauf une séance déjà enregistrée sur plus de 24 heures. */
  readonly extraDays: number;
}

/**
 * L'heure de fin d'une durée enregistrée. `day` : le jour de la séance, à l'heure de Paris ;
 * `null` pour un créneau, qui en a plusieurs, et se compte en journées de 24 heures.
 */
export function hoursFrom(startTime: string, minutes: number, day: string | null): Hours {
  const start = day === null ? null : localToInstant(day, startTime);
  if (day !== null && start !== null) {
    const end = instantToLocal(addMinutes(start, minutes));
    const days = daysBetween(day, end.day) - nights(startTime, end.time);
    return { startTime, endTime: end.time, extraDays: days };
  }
  const end = minutesOfDay(startTime) + minutes;
  const endTime = clock(end % MINUTES_A_DAY);
  const extraDays = Math.floor(end / MINUTES_A_DAY) - nights(startTime, endTime);
  return { startTime, endTime, extraDays };
}

/**
 * Du début à la fin, en minutes réelles ; `null` tant qu'il en manque un. La nuit du passage à
 * l'heure d'hiver, une fin entre 2 h et 3 h existe deux fois : la première est retenue.
 */
export function minutesOf(hours: Hours, day: string | null): number | null {
  const { startTime, endTime, extraDays } = hours;
  if (startTime === '' || endTime === '') {
    return null;
  }
  const days = extraDays + nights(startTime, endTime);
  if (day !== null && day !== '') {
    const start = localToInstant(day, startTime);
    const end = localToInstant(addDays(day, days), endTime);
    if (start !== null && end !== null) {
      return (end.getTime() - start.getTime()) / MINUTE_MS;
    }
  }
  return minutesOfDay(endTime) - minutesOfDay(startTime) + days * MINUTES_A_DAY;
}

/** Sous la fin : « 45 min », « 5 h, le lendemain ». */
export function endHint(hours: Hours, day: string | null): string {
  const minutes = minutesOf(hours, day);
  if (minutes === null) {
    return '';
  }
  const days = hours.extraDays + nights(hours.startTime, hours.endTime);
  const when = days === 0 ? '' : days === 1 ? ', le lendemain' : `, ${String(days)} jours après`;
  return `${durationLabel(minutes)}${when}`;
}

/** 1 quand la fin tombe le lendemain. */
function nights(startTime: string, endTime: string): 0 | 1 {
  return endTime <= startTime ? 1 : 0;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / (MINUTES_A_DAY * MINUTE_MS));
}

function clock(minutes: number): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}
