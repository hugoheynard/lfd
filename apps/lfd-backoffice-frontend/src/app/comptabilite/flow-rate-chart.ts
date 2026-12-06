import type { FlowRateWeekView } from '@lfd/backoffice-contracts';
import type { EChartsOption } from 'echarts';

import { countsLine, rateLabel, weekLabel } from './flow-rate-wording';

/**
 * **La courbe du taux de commandes passées par le flux**, semaine par semaine
 * (plan `le-pointage-et-les-rattrapages.md`, « Le détail ») — l'option
 * ECharts que `app-chart` dessine.
 *
 * Une semaine sans commande servie, ou d'avant le jour de mesure, n'a pas de
 * taux : elle est un **trou** dans le trait (`null`, `connectNulls: false`),
 * jamais un zéro qui ferait croire à une semaine où rien n'est passé.
 *
 * L'axe va toujours de 0 à 100 % : une échelle qui suivrait les valeurs ferait
 * d'un point d'écart une falaise.
 */

/** Une couleur de token fold, lue sur le document — repli neutre hors navigateur. */
function themeColor(name: string, fallback: string): string {
  if (typeof document === 'undefined') {
    return fallback;
  }
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** « 2026-11-23 » → « 23/11 », pour l'axe. */
function axisLabel(weekStart: string): string {
  const [, month = '', day = ''] = weekStart.split('-');
  return `${day}/${month}`;
}

/** Le taux d'une semaine pour le trait : `null` = un trou. */
export function curvePoint(week: FlowRateWeekView): number | null {
  return week.measured ? week.rate : null;
}

/** Ce qu'une semaine dit, en une phrase : la courbe et la liste lue à l'écran la partagent. */
export function weekSentence(week: FlowRateWeekView): string {
  if (!week.measured) {
    return `${weekLabel(week.weekStart)} : non mesurée.`;
  }
  const rate = rateLabel(week.rate);
  return rate === null
    ? `${weekLabel(week.weekStart)} : aucune commande servie.`
    : `${weekLabel(week.weekStart)} : ${rate} passées par le flux (${countsLine(week)}).`;
}

export function flowRateCurveOption(curve: readonly FlowRateWeekView[]): EChartsOption {
  const line = themeColor('--fold-color-primary', '#64748b');
  const muted = themeColor('--fold-color-text-muted', '#64748b');
  const grid = themeColor('--fold-color-border', '#e2e8f0');
  return {
    grid: { left: 4, right: 12, top: 12, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params;
        const week = first === undefined ? undefined : curve[first.dataIndex];
        return week === undefined ? '' : weekSentence(week);
      },
    },
    xAxis: {
      type: 'category',
      data: curve.map((week) => axisLabel(week.weekStart)),
      boundaryGap: false,
      axisLabel: { color: muted, fontSize: 10 },
      axisLine: { lineStyle: { color: grid } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 100,
      interval: 50,
      axisLabel: { color: muted, fontSize: 10, formatter: '{value} %' },
      splitLine: { lineStyle: { color: grid, type: 'dashed' } },
    },
    series: [
      {
        name: 'Passées par le flux',
        type: 'line',
        data: curve.map(curvePoint),
        connectNulls: false,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { color: line, width: 2 },
        itemStyle: { color: line },
      },
    ],
  };
}
