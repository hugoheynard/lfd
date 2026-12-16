/** Des jours de Paris, bornes comprises. */
export interface DayRange {
  readonly from: string;
  readonly to: string;
}

const DAY_LENGTH = 'AAAA-MM-JJ'.length;
const MONTH_LENGTH = 'AAAA-MM'.length;

/** Un jour nu se calcule en UTC : ce n'est pas un instant, l'heure d'été n'y touche pas. */
export function dayBefore(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, DAY_LENGTH);
}

/** Du premier du mois à aujourd'hui. */
export function monthToDate(today: string): DayRange {
  return { from: `${today.slice(0, MONTH_LENGTH)}-01`, to: today };
}

/** Le mois fini qui précède. */
export function lastMonth(today: string): DayRange {
  return monthToDate(dayBefore(monthToDate(today).from));
}

/** Les mois finis (`AAAA-MM`), du dernier au plus ancien. */
export function finishedMonths(today: string, count: number): readonly string[] {
  const months: string[] = [];
  let range = lastMonth(today);
  while (months.length < count) {
    months.push(range.to.slice(0, MONTH_LENGTH));
    range = lastMonth(range.to);
  }
  return months;
}

const MONTH_LABEL = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** « mars 2026 ». */
export function monthLabel(month: string): string {
  return MONTH_LABEL.format(new Date(`${month}-01T00:00:00Z`));
}
