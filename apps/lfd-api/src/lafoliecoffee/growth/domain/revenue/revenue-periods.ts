import { addDays } from "@lfd/contracts";
import type { RevenuePeriodKey } from "@lfd/backoffice-contracts";

/** Deux jours de passation à Paris, `AAAA-MM-JJ`, bornes comprises. */
export interface DaySpan {
  readonly from: string;
  readonly to: string;
}

export interface RevenuePeriods {
  readonly current: DaySpan;
  readonly previous: DaySpan;
}

/**
 * **La période lue, et celle à qui elle se compare.**
 *
 * - Le mois en cours se compare aux **mêmes jours** du mois d'avant : le 11,
 *   du 1er au 11. Le comparer au mois d'avant entier montrerait une chute tous
 *   les débuts de mois. Un jour qui n'existe pas (le 31 en novembre) s'arrête
 *   au dernier jour du mois.
 * - Un mois passé (`month`, `AAAA-MM`) se lit entier et se compare au mois
 *   d'avant entier : il est clos, la chute de début de mois n'existe plus. Un
 *   mois qui n'est pas passé se lit comme le mois en cours — l'avenir n'a pas
 *   de chiffre d'affaires.
 * - Une fenêtre de N jours se compare aux N jours qui la précèdent.
 */
export function revenuePeriodsOf(
  today: string,
  period: RevenuePeriodKey,
  month?: string,
): RevenuePeriods {
  if (period === "month" && month !== undefined && month < today.slice(0, 7)) {
    return closedMonthPeriods(month);
  }
  if (period === "month") {
    const current = { from: `${today.slice(0, 7)}-01`, to: today };
    const lastOfPrevious = addDays(current.from, -1);
    const sameDay = `${lastOfPrevious.slice(0, 7)}-${today.slice(8)}`;
    return {
      current,
      previous: {
        from: `${lastOfPrevious.slice(0, 7)}-01`,
        to: sameDay < lastOfPrevious ? sameDay : lastOfPrevious,
      },
    };
  }
  const length = Number(period);
  const from = addDays(today, 1 - length);
  return {
    current: { from, to: today },
    previous: { from: addDays(from, -length), to: addDays(from, -1) },
  };
}

function closedMonthPeriods(month: string): RevenuePeriods {
  const from = `${month}-01`;
  const previousLast = addDays(from, -1);
  return {
    current: { from, to: lastDayOf(month) },
    previous: { from: `${previousLast.slice(0, 7)}-01`, to: previousLast },
  };
}

/** Le dernier jour d'un mois `AAAA-MM` : la veille du 1er du suivant. */
function lastDayOf(month: string): string {
  const LAST_MONTH = 12;
  const [year, index] = month.split("-").map(Number) as [number, number];
  const next =
    index === LAST_MONTH ? `${year + 1}-01-01` : `${year}-${String(index + 1).padStart(2, "0")}-01`;
  return addDays(next, -1);
}

/** Tous les jours de la période, dans l'ordre. */
export function daysOf(span: DaySpan): readonly string[] {
  const days: string[] = [];
  for (let day = span.from; day <= span.to; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
}
