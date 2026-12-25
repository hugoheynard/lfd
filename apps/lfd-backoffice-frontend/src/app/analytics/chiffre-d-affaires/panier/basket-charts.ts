import type {
  BasketFamily,
  BasketGrain,
  BasketPeriod,
  BasketTrendView,
} from '@lfd/backoffice-contracts';
import type { BarSeriesOption, EChartsOption, LineSeriesOption } from 'echarts';
import { foldIsoWeek } from 'fold-ng';

import { bucketAxis } from '../../croissance/sector-grain';
import { familyKeyOf, TIER_COLORS, TIER_LABELS, TIERS } from './basket-format';

const AVERAGE = '#3b82f6';
const MEDIAN = '#f59e0b';
const TIER_NODE = '#64748b';
const PERCENT = 100;

/**
 * L'unité est sur chaque graduation : un nom d'axe passerait sous la légende sur
 * un téléphone. Le style est redit, l'option d'un axe remplaçant celui du socle.
 */
const MUTED_LABEL = { color: TIER_NODE, fontSize: 11 } as const;
const EURO_AXIS = { ...MUTED_LABEL, formatter: '{value} €' };
const PERCENT_AXIS = { ...MUTED_LABEL, formatter: '{value} %' };

/** Ce que montre l'empilement des familles : des euros, ou leur part du panier. */
export type FamilyMeasure = 'euros' | 'share';

const euros = (cents: number): number => Math.round(cents) / PERCENT;

const euroWords = (value: unknown): string =>
  typeof value === 'number'
    ? value.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
    : '—';

const percentWords = (value: unknown): string =>
  typeof value === 'number'
    ? `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
    : '—';

/** Ce que l’axe du temps lit d’une évolution. */
interface TrendAxis {
  readonly grain: BasketGrain;
  readonly points: readonly { readonly from: string }[];
}

/** « 30/11 » et son numéro de semaine ; la dernière période, inachevée, le dit. */
export function trendLabels({ points, grain }: TrendAxis): string[] {
  const { labels } = bucketAxis(
    points.map((point) => point.from),
    grain,
  );
  return points.map((point, index) => {
    const label = labels[index] ?? point.from;
    if (index === points.length - 1) {
      return `${label}\nen cours`;
    }
    return grain === 'week' ? `${label}\nS${String(foldIsoWeek(point.from))}` : label;
  });
}

/**
 * **Le panier moyen, et celui du milieu.** Quelques grosses commandes tirent la
 * moyenne vers le haut, jamais le milieu : l'écart entre les courbes le montre.
 * Une période sans commande laisse un trou, pas une chute à zéro.
 */
export function basketTrendOption(view: BasketTrendView): EChartsOption {
  const line = (
    name: string,
    color: string,
    type: 'solid' | 'dotted',
    cents: readonly (number | null)[],
  ): LineSeriesOption => ({
    name,
    type: 'line',
    symbol: type === 'solid' ? 'circle' : 'rect',
    symbolSize: 7,
    lineStyle: { color, width: 2, type },
    itemStyle: { color },
    data: cents.map((value) => (value === null ? null : euros(value))),
  });
  return {
    tooltip: { trigger: 'axis', valueFormatter: euroWords },
    xAxis: { type: 'category', data: trendLabels(view) },
    yAxis: { type: 'value', axisLabel: EURO_AXIS },
    series: [
      line(
        'Panier moyen',
        AVERAGE,
        'solid',
        view.points.map((point) => point.averageHtCents),
      ),
      line(
        'Panier du milieu',
        MEDIAN,
        'dotted',
        view.points.map((point) => point.medianHtCents),
      ),
    ],
  };
}

/** L'apport d'une famille à chaque pas, en euros ou en part ; `null` sans commande. */
export function familyValues(
  view: BasketTrendView,
  rank: number,
  measure: FamilyMeasure,
): readonly (number | null)[] {
  return view.points.map((point) => {
    const cents = point.families[rank]?.averageHtCents ?? 0;
    if (point.averageHtCents === null) {
      return null;
    }
    if (measure === 'euros') {
      return euros(cents);
    }
    return point.averageHtCents === 0 ? 0 : (cents / point.averageHtCents) * PERCENT;
  });
}

/** **De quoi est fait le panier moyen** : en euros, la hauteur de la barre EST le panier moyen. */
export function basketFamiliesOption(
  view: BasketTrendView,
  measure: FamilyMeasure,
  colors: ReadonlyMap<string, string>,
): EChartsOption {
  const series = view.families.map((family, rank): BarSeriesOption => ({
    name: family.name,
    type: 'bar',
    stack: 'basket',
    barMaxWidth: 36,
    itemStyle: { color: colors.get(familyKeyOf(family.familyId)) ?? TIER_NODE },
    data: [...familyValues(view, rank, measure)],
  }));
  return {
    legend: { type: 'scroll' },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      valueFormatter: measure === 'euros' ? euroWords : percentWords,
    },
    xAxis: { type: 'category', data: trendLabels(view) },
    yAxis:
      measure === 'euros'
        ? { type: 'value', axisLabel: EURO_AXIS }
        : { type: 'value', max: PERCENT, axisLabel: PERCENT_AXIS },
    series,
  };
}

/** La courbe d'une famille seule, sans axe : son échelle est la même pour toutes. */
export function familySparkOption(
  view: BasketTrendView,
  rank: number,
  measure: FamilyMeasure,
  max: number,
  color: string,
): EChartsOption {
  return {
    // Le nom est déjà écrit sur la vignette : la légende du socle recouvrirait la courbe.
    legend: { show: false },
    grid: { left: 4, right: 4, top: 6, bottom: 4, containLabel: false },
    tooltip: {
      trigger: 'axis',
      confine: true,
      valueFormatter: measure === 'euros' ? euroWords : percentWords,
    },
    xAxis: { type: 'category', show: false, data: trendLabels(view) },
    yAxis: { type: 'value', show: false, min: 0, max },
    series: [
      {
        name: view.families[rank]?.name ?? '',
        type: 'line',
        symbolSize: 5,
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        areaStyle: { color, opacity: 0.12 },
        data: [...familyValues(view, rank, measure)],
      },
    ],
  };
}

/**
 * **Des familles vers les tailles de panier.** La largeur d'un flux est ce
 * qu'il apporte au panier moyen, en euros. `null` sans commande : rien à couler.
 */
export function basketFlowOption(
  period: BasketPeriod,
  families: readonly BasketFamily[],
  colors: ReadonlyMap<string, string>,
): EChartsOption | null {
  if (period.flows.length === 0) {
    return null;
  }
  const names = new Map<string, string>([
    ...families.map(({ familyId, name }): [string, string] => [familyKeyOf(familyId), name]),
    ...TIERS.map((tier): [string, string] => [tier, TIER_LABELS[tier]]),
  ]);
  const wordsOf = (key: string): string => names.get(key) ?? key;
  const sold = families.filter(({ familyId }) =>
    period.flows.some((flow) => flow.familyId === familyId),
  );
  const reached = TIERS.filter((tier) => period.flows.some((flow) => flow.tier === tier));
  return {
    tooltip: {
      trigger: 'item',
      formatter: (params): string => {
        const [item] = Array.isArray(params) ? params : [params];
        const [source = '', target] = (item?.name ?? '').split(' > ');
        const title =
          target === undefined ? wordsOf(source) : `${wordsOf(source)} → ${wordsOf(target)}`;
        return `${escapeHtml(title)} : ${euroWords(item?.value)}`;
      },
    },
    series: [
      {
        type: 'sankey',
        left: 4,
        right: 120,
        top: 8,
        bottom: 8,
        nodeGap: 12,
        nodeWidth: 14,
        draggable: false,
        layoutIterations: 0,
        emphasis: { focus: 'adjacency' },
        label: {
          color: 'inherit',
          fontSize: 12,
          formatter: ({ name }) => wordsOf(name),
        },
        lineStyle: { color: 'source', opacity: 0.35 },
        data: [
          ...sold.map(({ familyId }) => ({
            name: familyKeyOf(familyId),
            itemStyle: { color: colors.get(familyKeyOf(familyId)) ?? TIER_NODE },
          })),
          ...reached.map((tier) => ({ name: tier, itemStyle: { color: TIER_NODE } })),
        ],
        links: period.flows.map((flow) => ({
          source: familyKeyOf(flow.familyId),
          target: flow.tier,
          value: euros(flow.averageHtCents),
        })),
      },
    ],
  };
}

/** L'infobulle d'ECharts est du HTML, et un nom de famille se saisit à la main. */
export function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** **Petits, moyens et gros paniers**, en part des commandes de chaque pas. */
export function basketTiersOption(view: BasketTrendView): EChartsOption {
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: percentWords },
    xAxis: { type: 'category', data: trendLabels(view) },
    yAxis: { type: 'value', max: PERCENT, axisLabel: PERCENT_AXIS },
    series: TIERS.map((tier): BarSeriesOption => ({
      name: TIER_LABELS[tier],
      type: 'bar',
      stack: 'orders',
      barMaxWidth: 36,
      itemStyle: { color: TIER_COLORS[tier] },
      data: view.points.map((point) =>
        point.orders === 0 ? null : (point.tiers[tier] / point.orders) * PERCENT,
      ),
    })),
  };
}
