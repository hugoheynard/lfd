import type { ProductSalesTrendView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import type { BarSeriesOption, EChartsOption } from 'echarts';

import { escapeHtml, trendLabels } from '../chiffre-d-affaires/panier/basket-charts';
import { centsGap, FAMILY_COLORS, familyKeyOf } from '../chiffre-d-affaires/panier/basket-format';
import { STORY_LABELS, type Mover } from './product-movers';
import { SEGMENT_LABELS, type MapPoint, type ProductMap } from './product-segments';

const UP = '#10b981';
const DOWN = '#ef4444';
const MUTED = '#64748b';
const DEPENDENT = '#f59e0b';
const CENTS = 100;
/** Le pas en cours n'est pas fini : il se lit plus pâle, comme au chiffre d'affaires. */
const CURRENT_OPACITY = 0.55;

const euros = (cents: number): number => Math.round(cents) / CENTS;

const euroWords = (value: unknown): string =>
  typeof value === 'number'
    ? value.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
    : '—';

const MUTED_LABEL = { color: MUTED, fontSize: 11 } as const;

const MOVER_ROW_PX = 26;
const MOVERS_FRAME_PX = 40;

export function moversHeight(movers: readonly Mover[]): string {
  return `${String(movers.length * MOVER_ROW_PX + MOVERS_FRAME_PX)}px`;
}

/** **Les hausses en haut, les baisses en bas** ; le signe est écrit, la couleur l'appuie. */
export function moversOption(movers: readonly Mover[], narrow: boolean): EChartsOption {
  // Une barre par SKU : deux produits du même nom ne doivent pas se confondre.
  const names = new Map(movers.map((mover) => [mover.sku, mover.name]));
  return {
    grid: { top: 4, right: 64, bottom: 4, left: 4, containLabel: true },
    tooltip: {
      trigger: 'item',
      confine: true,
      formatter: (params): string => {
        const [item] = Array.isArray(params) ? params : [params];
        const mover = item === undefined ? undefined : movers[item.dataIndex];
        if (mover === undefined) {
          return '';
        }
        const story = mover.story === null ? [] : [STORY_LABELS[mover.story]];
        return [escapeHtml(mover.name), centsGap(mover.gapCents, 0), ...story].join('<br/>');
      },
    },
    xAxis: { type: 'value', axisLabel: { show: false }, splitLine: { show: false } },
    yAxis: {
      type: 'category',
      inverse: true,
      data: movers.map((mover) => mover.sku),
      axisLabel: {
        ...MUTED_LABEL,
        width: narrow ? 110 : 220,
        overflow: 'truncate',
        formatter: (sku: string) => names.get(sku) ?? sku,
      },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 16,
        data: movers.map((mover) => ({
          key: mover.sku,
          value: euros(mover.gapCents),
          itemStyle: { color: mover.gapCents > 0 ? UP : DOWN, borderRadius: 3 },
          label: {
            show: true,
            // À droite aussi pour une baisse : à gauche, il couvrirait le nom.
            position: 'right' as const,
            ...MUTED_LABEL,
            formatter: centsGap(mover.gapCents, 0),
          },
        })),
      },
    ],
  };
}

/** Au-delà, les teintes se confondent : le reste s'additionne sous « Autres ». */
const TREND_SERIES = 8;

interface TrendSeries {
  /** Ce qu'un clic ouvre : une famille, un produit ; `null` : le reste. */
  readonly key: string | null;
  readonly name: string;
  readonly color: string;
  readonly values: readonly number[];
}

/** Les familles, ou les produits d'une famille, du plus gros au plus petit. */
export function trendSeriesOf(
  view: ProductSalesTrendView,
  family: string | null,
  colors: ReadonlyMap<string, string>,
): readonly TrendSeries[] {
  if (family === null) {
    return view.families.map((row) => {
      const key = familyKeyOf(row.familyId);
      return {
        key,
        name: row.name,
        color: colors.get(key) ?? MUTED,
        values: row.revenueHtCents,
      };
    });
  }
  const products = view.products.filter((row) => familyKeyOf(row.familyId) === family);
  const named = products.slice(0, TREND_SERIES).map((row, index): TrendSeries => ({
    key: row.sku,
    // La légende d'ECharts se lit par nom : deux homonymes n'y feraient qu'un.
    name: products.some((other) => other !== row && other.name === row.name)
      ? `${row.name} (${row.sku})`
      : row.name,
    color: FAMILY_COLORS[index] ?? MUTED,
    values: row.revenueHtCents,
  }));
  const rest = products.slice(TREND_SERIES);
  return rest.length === 0
    ? named
    : [
        ...named,
        {
          key: null,
          name: `Autres (${String(rest.length)})`,
          color: MUTED,
          values: view.spans.map((_, index) =>
            rest.reduce((sum, row) => sum + (row.revenueHtCents[index] ?? 0), 0),
          ),
        },
      ];
}

/** **Les ventes pas à pas, empilées** : la hauteur est le total, les couches disent d'où il vient. */
export function salesTrendOption(
  view: ProductSalesTrendView,
  series: readonly TrendSeries[],
): EChartsOption {
  const last = view.spans.length - 1;
  return {
    legend: { type: 'scroll' },
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: { type: 'shadow' },
      valueFormatter: euroWords,
    },
    xAxis: { type: 'category', data: trendLabels({ grain: view.grain, points: view.spans }) },
    yAxis: { type: 'value', axisLabel: { ...MUTED_LABEL, formatter: '{value} €' } },
    series: series.map((row): BarSeriesOption => ({
      name: row.name,
      type: 'bar',
      stack: 'sales',
      barMaxWidth: 36,
      itemStyle: { color: row.color },
      data: row.values.map((cents, index) => ({
        ...(row.key === null ? {} : { key: row.key }),
        value: euros(cents),
        itemStyle: { opacity: index === last ? CURRENT_OPACITY : 1 },
      })),
    })),
  };
}

const PERCENT = 100;
const MIN_BUBBLE = 10;
const BUBBLE_SPAN = 34;
/** Les plus grosses bulles portent leur nom ; les autres le disent au survol. */
const NAMED_BUBBLES = 6;
/** Au-delà de cette part de l'axe, un nom n'a plus la place à droite. */
const LABEL_FLIP = 0.7;

/** **Une bulle par produit** : sa surface suit ses ventes, sa couleur sa famille. */
export function productMapOption(
  map: ProductMap,
  colors: ReadonlyMap<string, string>,
  narrow: boolean,
): EChartsOption {
  const points = [...map.points].sort(
    (left, right) => right.row.revenueHtCents - left.row.revenueHtCents,
  );
  const biggest = Math.max(1, points[0]?.row.revenueHtCents ?? 1);
  const mostClients = Math.max(...points.map((point) => point.row.clients));
  const corner = (
    segment: keyof typeof SEGMENT_LABELS,
    position: 'insideTopLeft' | 'insideTopRight' | 'insideBottomLeft' | 'insideBottomRight',
  ) => ({
    name: SEGMENT_LABELS[segment],
    label: { position, color: MUTED, fontSize: 11 },
    itemStyle: { color: 'transparent' },
  });
  return {
    grid: { top: 16, right: 24, bottom: 28, left: 4, containLabel: true },
    tooltip: {
      trigger: 'item',
      confine: true,
      formatter: (params): string => {
        const [item] = Array.isArray(params) ? params : [params];
        const point = item === undefined ? undefined : points[item.dataIndex];
        return point === undefined ? '' : pointWords(point);
      },
    },
    xAxis: {
      type: 'value',
      name: 'Clients',
      nameLocation: 'middle',
      nameGap: 24,
      nameTextStyle: MUTED_LABEL,
      min: 0,
      minInterval: 1,
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: PERCENT,
      axisLabel: { ...MUTED_LABEL, formatter: '{value} %' },
    },
    series: [
      {
        type: 'scatter',
        clip: false,
        labelLayout: { hideOverlap: true },
        markArea: {
          silent: true,
          data: [
            [
              { ...corner('niche', 'insideTopLeft'), xAxis: 0, yAxis: map.averageReturning },
              { xAxis: map.averageClients, yAxis: PERCENT },
            ],
            [
              {
                ...corner('pillar', 'insideTopRight'),
                xAxis: map.averageClients,
                yAxis: map.averageReturning,
              },
              { xAxis: 'max', yAxis: PERCENT },
            ],
            [
              { ...corner('quiet', 'insideBottomLeft'), xAxis: 0, yAxis: 0 },
              { xAxis: map.averageClients, yAxis: map.averageReturning },
            ],
            [
              { ...corner('tried', 'insideBottomRight'), xAxis: map.averageClients, yAxis: 0 },
              { xAxis: 'max', yAxis: map.averageReturning },
            ],
          ],
        },
        markLine: {
          silent: true,
          symbol: 'none',
          label: { show: false },
          lineStyle: { color: MUTED, type: 'dashed', opacity: 0.5 },
          data: [{ xAxis: map.averageClients }, { yAxis: map.averageReturning }],
        },
        data: points.map((point, index) => ({
          key: point.row.sku,
          value: [point.row.clients, Math.round(point.returning)],
          // La racine : c'est la surface qui suit les ventes, pas le diamètre.
          symbolSize:
            MIN_BUBBLE + BUBBLE_SPAN * Math.sqrt(Math.max(0, point.row.revenueHtCents) / biggest),
          itemStyle: {
            color: colors.get(familyKeyOf(point.row.familyId)) ?? MUTED,
            opacity: 0.7,
            borderColor: point.dependent ? DEPENDENT : '#ffffff',
            borderWidth: point.dependent ? 3 : 1,
          },
          label: {
            show: !narrow && index < NAMED_BUBBLES,
            // Près du bord droit, le nom passe à gauche : il serait coupé.
            position:
              point.row.clients > mostClients * LABEL_FLIP ? ('left' as const) : ('right' as const),
            ...MUTED_LABEL,
            formatter: point.row.name,
          },
        })),
      },
    ],
  };
}

function pointWords({ row, returning, segment, dependent }: MapPoint): string {
  return [
    `<strong>${escapeHtml(row.name)}</strong>`,
    SEGMENT_LABELS[segment],
    `${formatCents(row.revenueHtCents)} HT · ${String(row.orders)} commande${row.orders > 1 ? 's' : ''}`,
    `${String(row.clients)} client${row.clients > 1 ? 's' : ''}, ${String(Math.round(returning))} % en reprennent`,
    ...(dependent ? ['Un seul client fait plus de la moitié des ventes'] : []),
  ].join('<br/>');
}
