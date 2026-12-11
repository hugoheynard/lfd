import type { RevenueReportView } from '@lfd/backoffice-contracts';
import type { EChartsOption } from 'echarts';

import { bucketAxis, foldDaily } from '../croissance/sector-grain';

const CURRENT = '#3b82f6';
const PREVIOUS = '#64748b';

/** Au-delà, un point par jour ne se lit plus : on regroupe par semaine. */
const MAX_DAILY_POINTS = 92;

const euros = (cents: number): number => Math.round(cents) / 100;

/**
 * **Le CA HT de la période, et la précédente en pointillé**, alignées par rang :
 * le 3e jour se compare au 3e jour. Une période d'avant plus courte (février)
 * s'arrête, elle ne tombe pas à zéro.
 */
export function revenueChartOption(view: RevenueReportView): EChartsOption {
  const { days } = view.current;
  const grain = days.length > MAX_DAILY_POINTS ? 'week' : 'day';
  const axis = bucketAxis(
    days.map((point) => point.day),
    grain,
  );
  const current = foldDaily(
    axis,
    days.map((point) => point.revenueHtCents),
  );
  const previous =
    grain === 'week'
      ? foldDaily(
          axis,
          view.previous.days.map((point) => point.revenueHtCents),
        )
      : days.map((_, index) => view.previous.days[index]?.revenueHtCents ?? null);
  return {
    legend: { top: 0 },
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value): string =>
        typeof value === 'number'
          ? value.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
          : '—',
    },
    xAxis: { type: 'category', data: [...axis.labels], boundaryGap: false },
    yAxis: { type: 'value', name: '€ HT' },
    series: [
      {
        name: 'Période',
        type: 'line',
        symbol: 'none',
        data: current.map(euros),
        lineStyle: { color: CURRENT, width: 2 },
        areaStyle: { color: CURRENT, opacity: 0.12 },
        itemStyle: { color: CURRENT },
      },
      {
        name: 'Période précédente',
        type: 'line',
        symbol: 'none',
        data: previous.map((cents) => (cents === null ? null : euros(cents))),
        lineStyle: { color: PREVIOUS, width: 2, type: 'dashed' },
        itemStyle: { color: PREVIOUS },
      },
    ],
  };
}
