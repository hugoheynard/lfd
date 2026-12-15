const MONTH_LENGTH = 'AAAA-MM'.length;

/** Le mois `AAAA-MM` décalé de `step` mois. */
export function shiftMonth(month: string, step: number): string {
  const [year, monthOfYear] = month.split('-').map(Number);
  return new Date(Date.UTC(year ?? 0, (monthOfYear ?? 1) - 1 + step, 1))
    .toISOString()
    .slice(0, MONTH_LENGTH);
}
