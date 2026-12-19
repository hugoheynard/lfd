import type { ProductTrendView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import type { EChartsOption } from 'echarts';
import { foldIsoWeek } from 'fold-ng';

import { shortEuros } from '../chiffre-d-affaires/revenue-format';
import { bucketAxis } from '../croissance/sector-grain';
import { quantityLabel } from './product-sales-format';

const BAR = '#3b82f6';
const MUTED = '#64748b';

/** La barre en cours n'est pas finie : elle se lit plus pâle, comme au chiffre d'affaires. */
const CURRENT_OPACITY = 0.55;

const euros = (cents: number): number => Math.round(cents) / 100;

/**
 * **Le HT d'un produit, une barre par jour, semaine ou mois** — la forme des
 * barres du chiffre d'affaires (`revenue-bars-chart.ts`), sur un seul produit.
 * L'infobulle ajoute la quantité, chaque unité à part, et les commandes.
 */
export function productBarsOption(view: ProductTrendView, amounts: boolean): EChartsOption {
  const { bars, grain } = view;
  const labels = bucketAxis(
    bars.map((bar) => bar.from),
    grain,
  ).labels;
  const last = bars.length - 1;
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params): string => {
        const first = Array.isArray(params) ? params[0] : params;
        const bar = first === undefined ? undefined : bars[first.dataIndex];
        if (bar === undefined) {
          return '';
        }
        const orders = `${String(bar.orders)} commande${bar.orders === 1 ? '' : 's'}`;
        return [
          first?.name ?? '',
          `${formatCents(bar.revenueHtCents)} HT`,
          quantityLabel(bar.pieces, bar.weightGrams),
          orders,
        ].join('<br/>');
      },
    },
    xAxis: {
      type: 'category',
      data: labels.map((label, index) => {
        const bar = bars[index];
        if (index === last) {
          return `${label}\nen cours`;
        }
        return grain === 'week' && bar !== undefined
          ? `${label}\nS${String(foldIsoWeek(bar.from))}`
          : label;
      }),
    },
    yAxis: { type: 'value', name: '€ HT' },
    series: [
      {
        name: 'HT',
        type: 'bar',
        barMaxWidth: 36,
        itemStyle: { color: BAR, borderRadius: [3, 3, 0, 0] },
        ...(amounts
          ? {
              label: {
                show: true,
                position: 'top',
                color: MUTED,
                fontSize: 11,
                formatter: ({ value }: { value: unknown }) =>
                  typeof value === 'number' ? shortEuros(value) : '',
              },
              labelLayout: { hideOverlap: true },
            }
          : {}),
        data: bars.map((bar, index) => ({
          value: euros(bar.revenueHtCents),
          itemStyle: { opacity: index === last ? CURRENT_OPACITY : 1 },
        })),
      },
    ],
  };
}
