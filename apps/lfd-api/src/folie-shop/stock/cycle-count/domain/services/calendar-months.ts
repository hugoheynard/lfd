const MONTHS_IN_YEAR = 12;

/**
 * Le même jour `months` mois plus tard (ou plus tôt) ; le dernier du mois
 * quand il n'existe pas : le 31 janvier plus un mois est le 28 février.
 *
 * @param day un jour du calendrier, `AAAA-MM-JJ`.
 */
export function shiftMonths(day: string, months: number): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  const index = year * MONTHS_IN_YEAR + (month - 1) + months;
  const toYear = Math.floor(index / MONTHS_IN_YEAR);
  const toMonth = (index % MONTHS_IN_YEAR) + 1;
  const last = new Date(Date.UTC(toYear, toMonth, 0)).getUTCDate();
  return [String(toYear), pad(toMonth), pad(Math.min(date, last))].join("-");
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
