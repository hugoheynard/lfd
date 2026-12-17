import type { AdoptionCounts, OrderAdoptionTrendView } from '@lfd/backoffice-contracts';
import type { EChartsOption } from 'echarts';
import { foldIsoWeek } from 'fold-ng';

import { bucketAxis } from '../croissance/sector-grain';

const RATE = '#3b82f6';
const PICKUPS = '#f59e0b';
const FULL_RATE = 100;
/** La barre en cours n'est pas finie : elle se lit plus pâle que les autres. */
const CURRENT_OPACITY = 0.55;

/**
 * **La part prise par l'équipe**, une barre par pas. Un pas sans commande n'a
 * pas de barre : 0 % dirait que tous les clients ont commandé seuls.
 */
export function teamRateOption(view: OrderAdoptionTrendView): EChartsOption {
  return barsOption(view, {
    name: 'Prises par l’équipe',
    color: RATE,
    axis: { type: 'value', min: 0, max: FULL_RATE, axisLabel: { formatter: '{value} %' } },
    values: view.points.map(({ inAdvance }) =>
      inAdvance.orders === 0
        ? null
        : Math.round((inAdvance.teamOrders / inAdvance.orders) * FULL_RATE),
    ),
    explain: (index) => countsText(view.points[index]?.inAdvance),
  });
}

/** **Les retraits immédiats**, en nombre : seule l'équipe les saisit, leur taux serait toujours de 100 %. */
export function immediatePickupOption(view: OrderAdoptionTrendView): EChartsOption {
  return barsOption(view, {
    name: 'Retraits immédiats',
    color: PICKUPS,
    axis: { type: 'value', min: 0, minInterval: 1 },
    values: view.points.map(({ immediatePickup }) => immediatePickup.orders),
    explain: (index) =>
      `${(view.points[index]?.immediatePickup.orders ?? 0).toLocaleString('fr-FR')} retraits immédiats`,
  });
}

function countsText(counts: AdoptionCounts | undefined): string {
  if (counts === undefined || counts.orders === 0) {
    return 'Aucune commande';
  }
  const rate = Math.round((counts.teamOrders / counts.orders) * FULL_RATE);
  return `${String(rate)} % par l’équipe : ${String(counts.teamOrders)} sur ${String(counts.orders)}`;
}

interface Bars {
  readonly name: string;
  readonly color: string;
  readonly axis: NonNullable<EChartsOption['yAxis']>;
  readonly values: readonly (number | null)[];
  readonly explain: (index: number) => string;
}

function barsOption(view: OrderAdoptionTrendView, bars: Bars): EChartsOption {
  const { points, grain } = view;
  const last = points.length - 1;
  const labels = bucketAxis(
    points.map((point) => point.from),
    grain,
  ).labels.map((label, index) => {
    if (index === last) {
      return `${label}\nen cours`;
    }
    return grain === 'week'
      ? `${label}\nS${String(foldIsoWeek(points[index]?.from ?? ''))}`
      : label;
  });
  return {
    legend: { show: false },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const index = (Array.isArray(params) ? params[0] : params)?.dataIndex ?? 0;
        return `${(labels[index] ?? '').replace('\n', ' · ')}<br/>${bars.explain(index)}`;
      },
    },
    xAxis: { type: 'category', data: labels },
    yAxis: bars.axis,
    series: [
      {
        name: bars.name,
        type: 'bar',
        barMaxWidth: 36,
        itemStyle: { color: bars.color, borderRadius: [3, 3, 0, 0] },
        data: bars.values.map((value, index) => ({
          value,
          itemStyle: { opacity: index === last ? CURRENT_OPACITY : 1 },
        })),
      },
    ],
  };
}
