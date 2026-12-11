import type { RevenueBarsView } from '@lfd/backoffice-contracts';
import type { EChartsOption } from 'echarts';

import { bucketAxis } from '../croissance/sector-grain';

const TOTAL = '#3b82f6';
const B2B = '#8b5cf6';
const B2C = '#10b981';
const UNKNOWN = '#64748b';

/** La barre en cours n'est pas finie : elle se lit plus pâle que les autres. */
const CURRENT_OPACITY = 0.55;

const euros = (cents: number): number => Math.round(cents) / 100;

/**
 * **Le CA HT, une barre par jour, semaine ou mois** ; avec `split`, le B2B et
 * le B2C viennent à côté du total. Les commandes d'avant la distinction n'ont
 * leur barre que s'il y en a : sans elles, B2B + B2C redonne le total.
 */
export function revenueBarsOption(view: RevenueBarsView, split: boolean): EChartsOption {
  const { bars, grain } = view;
  const labels = bucketAxis(
    bars.map((bar) => bar.from),
    grain,
  ).labels;
  const series = [bar(view, 'Total', TOTAL, (item) => item.revenueHtCents)];
  if (split) {
    series.push(
      bar(view, 'B2B', B2B, (item) => item.byClienteleHtCents.pro),
      bar(view, 'B2C', B2C, (item) => item.byClienteleHtCents.public),
    );
    if (bars.some((item) => item.byClienteleHtCents.unknown > 0)) {
      series.push(bar(view, 'Non renseigné', UNKNOWN, (item) => item.byClienteleHtCents.unknown));
    }
  }
  return {
    legend: { show: split, top: 0 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      valueFormatter: (value): string =>
        typeof value === 'number'
          ? value.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
          : '—',
    },
    xAxis: {
      type: 'category',
      // Sur sa propre ligne : à côté, le libellé élargi en masquerait d'autres.
      data: labels.map((label, index) =>
        index === labels.length - 1 ? `${label}\nen cours` : label,
      ),
    },
    yAxis: { type: 'value', name: '€ HT' },
    series,
  };
}

function bar(
  view: RevenueBarsView,
  name: string,
  color: string,
  pick: (item: RevenueBarsView['bars'][number]) => number,
) {
  return {
    name,
    type: 'bar' as const,
    barMaxWidth: 36,
    barGap: '8%',
    itemStyle: { color, borderRadius: [3, 3, 0, 0] },
    data: view.bars.map((item, index) => ({
      value: euros(pick(item)),
      itemStyle: { opacity: index === view.bars.length - 1 ? CURRENT_OPACITY : 1 },
    })),
  };
}
