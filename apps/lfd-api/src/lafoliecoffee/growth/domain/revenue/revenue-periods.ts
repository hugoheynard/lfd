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
 * - Une fenêtre de N jours se compare aux N jours qui la précèdent.
 */
export function revenuePeriodsOf(today: string, period: RevenuePeriodKey): RevenuePeriods {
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

/** Tous les jours de la période, dans l'ordre. */
export function daysOf(span: DaySpan): readonly string[] {
  const days: string[] = [];
  for (let day = span.from; day <= span.to; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
}
