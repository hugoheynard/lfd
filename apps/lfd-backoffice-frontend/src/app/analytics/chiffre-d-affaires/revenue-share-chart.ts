import type { EChartsOption } from 'echarts';

import type { ShareRow } from './revenue-format';

/** Une couleur par rang de part, assez distinctes en clair comme en sombre. */
const SHARE_COLORS = [
  '#3b82f6',
  '#f59e0b',
  '#10b981',
  '#8b5cf6',
  '#ef4444',
  '#06b6d4',
  '#ec4899',
  '#84cc16',
  '#f97316',
  '#6366f1',
  '#14b8a6',
  '#a3a3a3',
] as const;

const euros = (cents: number): number => Math.round(cents) / 100;

/**
 * **Une répartition du CA en anneau** : deux parts d'un tout se lisent d'un
 * coup d'œil en angle. Le total est au centre ; les chiffres exacts et
 * l'évolution restent dans le tableau voisin, qui sert de légende — l'angle
 * seul ne dit ni le montant ni la tendance. Sans vente, pas d'anneau : un
 * cercle vide ferait croire à une part.
 */
export function revenueShareChartOption(
  rows: readonly ShareRow[],
  total: string,
): EChartsOption | null {
  if (rows.every((row) => row.revenueHtCents === 0)) {
    return null;
  }
  return {
    color: [...SHARE_COLORS],
    tooltip: {
      trigger: 'item',
      formatter: '{b} : {d} %',
    },
    title: {
      text: total,
      subtext: 'CA HT',
      left: 'center',
      top: 'center',
      textStyle: { fontSize: 15, fontWeight: 'bold' },
      subtextStyle: { fontSize: 12 },
    },
    series: [
      {
        type: 'pie',
        radius: ['58%', '82%'],
        avoidLabelOverlap: true,
        label: { show: false },
        data: rows.map((row) => ({ name: row.label, value: euros(row.revenueHtCents) })),
      },
    ],
  };
}
