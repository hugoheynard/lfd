/** Ce qui reste avant un instant, découpé pour être lu. */
export interface TimeLeft {
  readonly days: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
}

const SECOND_MS = 1000;
const MINUTE_S = 60;
const HOUR_S = 3600;
const DAY_S = 86_400;

/**
 * Le temps qui sépare `now` de `instant`, arrondi à la seconde SUPÉRIEURE : le
 * décompte n'affiche zéro qu'une fois l'heure atteinte. `null` quand elle l'est,
 * ou quand l'instant est illisible.
 */
export function timeLeftUntil(instant: string, now: Date): TimeLeft | null {
  const left = Date.parse(instant) - now.getTime();
  if (Number.isNaN(left) || left <= 0) {
    return null;
  }
  const total = Math.ceil(left / SECOND_MS);
  return {
    days: Math.floor(total / DAY_S),
    hours: Math.floor((total % DAY_S) / HOUR_S),
    minutes: Math.floor((total % HOUR_S) / MINUTE_S),
    seconds: total % MINUTE_S,
  };
}

/** L'heure est-elle passée ? Un instant illisible ne l'est jamais. */
export function isReached(instant: string, now: Date): boolean {
  return Date.parse(instant) <= now.getTime();
}
