import { addDays, instantToLocal, localToInstant, type LocalMoment } from "@lfd/contracts";

import { NonexistentLocalTimeError } from "../errors/event-errors.js";

/** Un jour et une heure, tels que l'équipe les saisit : à l'heure de Paris. */
export type ParisMoment = LocalMoment;

const DAY_MS = 24 * 60 * 60 * 1000;

/** @throws {NonexistentLocalTimeError} la nuit du passage à l'heure d'été. */
export function instantOf({ day, time }: ParisMoment): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new NonexistentLocalTimeError(day, time);
  }
  return instant;
}

/** Combien de jours du calendrier séparent deux jours. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** Le même horaire, tant de jours plus tard : 22 h reste 22 h, changement d'heure compris. */
export function shifted(instant: Date, days: number): ParisMoment {
  const { day, time } = instantToLocal(instant);
  return { day: addDays(day, days), time };
}

export function sameInstant(a: Date | null, b: Date | null): boolean {
  return a?.getTime() === b?.getTime();
}

/** « 2026-12-18 22:00 », pour le journal. */
export function readable(instant: Date): string {
  const { day, time } = instantToLocal(instant);
  return `${day} ${time}`;
}
