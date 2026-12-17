import { addMinutes, instantToLocal, localToInstant, addDays } from "@lfd/contracts";

const MINUTES_A_DAY = 24 * 60;

/**
 * L'instant qui précède un début de tant de minutes. Les jours entiers se
 * comptent au calendrier : « trois semaines avant » 22 h reste 22 h, même si
 * l'heure a changé entre-temps.
 */
export function beforeStart(startsAt: Date, minutes: number): Date {
  const days = Math.trunc(minutes / MINUTES_A_DAY);
  const { day, time } = instantToLocal(startsAt);
  const sameTime = days === 0 ? startsAt : localToInstant(addDays(day, -days), time);
  return sameTime === null
    ? addMinutes(startsAt, -minutes)
    : addMinutes(sameTime, -(minutes % MINUTES_A_DAY));
}
