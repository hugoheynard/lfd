import type { RevenueReportView } from '@lfd/backoffice-contracts';
import type { EChartsOption } from 'echarts';

import { shortDay } from './revenue-format';

const CURRENT = '#3b82f6';
const PREVIOUS = '#64748b';

const euros = (cents: number): number => Math.round(cents) / 100;

/**
 * **Le CA HT cumulé depuis le début de la période, et celui de la précédente
 * en pointillé** : l'écart entre les deux courbes est l'avance ou le retard du
 * jour. Elles sont alignées par rang, le 3e jour face au 3e jour ; une période
 * d'avant plus courte (février) s'arrête. Sans aucune vente avant, elle n'a pas
 * de courbe : une ligne à zéro ferait croire à une avance.
 */
export function revenueChartOption(view: RevenueReportView): EChartsOption {
  const { days } = view.current;
  const series = [
    line(
      'Période',
      CURRENT,
      'solid',
      days.map((point) => point.cumulativeHtCents),
    ),
  ];
  if (view.previous.revenueHtCents > 0) {
    series.push(
      line(
        'Période précédente',
        PREVIOUS,
        'dashed',
        days.map((_, index) => view.previous.days[index]?.cumulativeHtCents ?? null),
      ),
    );
  }
  return {
    legend: { top: 0 },
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value): string =>
        typeof value === 'number'
          ? value.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
          : '—',
    },
    xAxis: {
      type: 'category',
      data: days.map((point) => shortDay(point.day)),
      boundaryGap: false,
    },
    yAxis: { type: 'value', name: '€ HT' },
    series,
  };
}

function line(
  name: string,
  color: string,
  type: 'solid' | 'dashed',
  cents: readonly (number | null)[],
) {
  return {
    name,
    type: 'line' as const,
    symbol: 'none',
    data: cents.map((value) => (value === null ? null : euros(value))),
    lineStyle: { color, width: 2, type },
    itemStyle: { color },
    areaStyle: { color, opacity: type === 'solid' ? 0.12 : 0 },
  };
}
