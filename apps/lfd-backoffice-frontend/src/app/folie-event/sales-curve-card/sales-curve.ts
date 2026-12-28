import type { FolieEventSalesCurveView } from '@lfd/backoffice-contracts';

import type { ChartOption } from '../../shared/chart/chart';
import { dayLabel } from '../data/labels';

/** Un jour de la courbe : ce qui s'est pris ce jour-là, et le total à la fin du jour. */
export interface CurveDay {
  readonly day: string;
  readonly count: number;
  readonly total: number;
}

/**
 * Tous les jours du premier au dernier jour de vente, ceux sans vente compris :
 * une courbe qui les sauterait montrerait un rythme qui n'existe pas.
 * `ticketTypeId` vide : tous les tarifs. L'étendue est celle de l'événement
 * entier : changer de tarif ne change pas l'axe.
 */
export function curveDays(
  { ticketTypes }: FolieEventSalesCurveView,
  ticketTypeId: string,
): readonly CurveDay[] {
  const allDays = ticketTypes.flatMap(({ days }) => days.map(({ day }) => day)).sort();
  const [first] = allDays;
  const last = allDays.at(-1);
  if (first === undefined || last === undefined) {
    return [];
  }
  const counts = new Map<string, number>();
  for (const { id, days } of ticketTypes) {
    if (ticketTypeId === '' || ticketTypeId === id) {
      for (const { day, count } of days) {
        counts.set(day, (counts.get(day) ?? 0) + count);
      }
    }
  }
  const curve: CurveDay[] = [];
  let total = 0;
  for (let day = first; day <= last; day = nextDay(day)) {
    const count = counts.get(day) ?? 0;
    total += count;
    curve.push({ day, count, total });
  }
  return curve;
}

/** Les jours du calendrier n'ont pas d'heure : comptés en UTC, aucun n'en a 23 ou 25. */
function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function places(count: number): string {
  return `${count.toLocaleString('fr-FR')} place${Math.abs(count) > 1 ? 's' : ''}`;
}

/** « jeu. 17 déc. 2026 : 42 places en tout, 5 ce jour-là ». */
export function daySentence({ day, count, total }: CurveDay): string {
  return `${dayLabel(day)} : ${places(total)} en tout, ${count.toLocaleString('fr-FR')} ce jour-là`;
}

/** « 17/12 », pour l'axe. */
function axisLabel(day: string): string {
  const [, month = '', date = ''] = day.split('-');
  return `${date}/${month}`;
}

/** Une seule ligne, cumulée : le titre la nomme, sans légende. */
export function curveOption(days: readonly CurveDay[], line: string): ChartOption {
  return {
    legend: { show: false },
    grid: { left: 4, right: 16, top: 12, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params;
        const day = first === undefined ? undefined : days[first.dataIndex];
        return day === undefined ? '' : daySentence(day);
      },
    },
    xAxis: {
      type: 'category',
      data: days.map(({ day }) => axisLabel(day)),
      boundaryGap: false,
    },
    yAxis: { type: 'value', min: 0, minInterval: 1 },
    series: [
      {
        name: 'Places prises',
        type: 'line',
        data: days.map(({ total }) => total),
        symbol: 'circle',
        symbolSize: 8,
        // Un seul jour n'a pas de trait : son point doit se voir.
        showSymbol: days.length === 1,
        lineStyle: { color: line, width: 2 },
        itemStyle: { color: line },
        areaStyle: { color: line, opacity: 0.1 },
      },
    ],
  };
}
