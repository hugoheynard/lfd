const EUROS = /^(\d{1,6})(?:[.,](\d{1,2}))?$/u;
const CENTS = 100;
const MINUTES_AN_HOUR = 60;
const MINUTES_A_DAY = 24 * MINUTES_AN_HOUR;

/** « 12,50 » → 1250, zéro compris ; `null` si illisible. Sans flottant. */
export function centsOf(raw: string): number | null {
  const match = EUROS.exec(raw.replace(/\s|€/gu, ''));
  if (match === null) {
    return null;
  }
  return Number(match[1]) * CENTS + Number((match[2] ?? '').padEnd(2, '0'));
}

/** 1250 → « 12,50 » ; 1200 → « 12 ». */
export function eurosOf(cents: number): string {
  const rest = cents % CENTS;
  const euros = String(Math.trunc(cents / CENTS));
  return rest === 0 ? euros : `${euros},${String(rest).padStart(2, '0')}`;
}

/** Des heures ou des jours saisis, parfois à virgule, en minutes entières. */
export function minutesFromHours(hours: number | null): number | null {
  return hours === null ? null : Math.round(hours * MINUTES_AN_HOUR);
}

export function minutesFromDays(days: number | null): number | null {
  return days === null ? null : Math.round(days * MINUTES_A_DAY);
}

export function hoursOf(minutes: number | null): number | null {
  return minutes === null ? null : minutes / MINUTES_AN_HOUR;
}

export function daysOf(minutes: number | null): number | null {
  return minutes === null ? null : minutes / MINUTES_A_DAY;
}

/** « 45 min », « 5 h », « 1 h 30 » : une durée saisie en minutes, relue en clair. Vide sans durée. */
export function durationLabel(minutes: number | null): string {
  if (minutes === null || !Number.isInteger(minutes) || minutes <= 0) {
    return '';
  }
  const rest = minutes % MINUTES_AN_HOUR;
  if (minutes < MINUTES_AN_HOUR) {
    return `${String(minutes)} min`;
  }
  const hours = `${String(Math.floor(minutes / MINUTES_AN_HOUR))} h`;
  return rest === 0 ? hours : `${hours} ${String(rest).padStart(2, '0')}`;
}
