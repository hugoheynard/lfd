import {
  REVENUE_PAYMENT_MODE_GRAINS,
  REVENUE_PAYMENT_MODES,
  type RevenuePaymentMode,
  type RevenuePaymentModeGrain,
  type RevenuePaymentModePeriod,
  type RevenuePaymentModeShare,
  type RevenuePaymentModesTrendView,
  type RevenuePaymentModesView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import type { BarSeriesOption, EChartsOption } from 'echarts';
import type { FoldViewToggleOption } from 'fold-ng';

import { bucketAxis } from '../croissance/sector-grain';
import { deltaOf, percentOf } from './revenue-format';

/** Les mots de la fiche client, pour qu'un mode porte le même nom partout. */
export const PAYMENT_MODE_LABELS: Readonly<Record<RevenuePaymentMode, string>> = {
  sepa_debit: 'Prélèvement SEPA',
  bank_transfer: 'Virement bancaire',
  card: 'Carte à la commande',
  card_link: 'Carte bancaire, par lien',
  unconfirmed: 'Moyen à confirmer',
};

/** Un mode garde sa couleur d'un graphe à l'autre. */
const PAYMENT_MODE_COLORS: Readonly<Record<RevenuePaymentMode, string>> = {
  sepa_debit: '#3b82f6',
  bank_transfer: '#f59e0b',
  card: '#10b981',
  card_link: '#8b5cf6',
  unconfirmed: '#64748b',
};

/** Ce que l'évolution mesure : la part des comptes, ou celle du CA. */
export type PaymentModeMeasure = 'accounts' | 'revenue';

export const PAYMENT_MODE_MEASURE_OPTIONS: readonly (FoldViewToggleOption & {
  readonly value: PaymentModeMeasure;
})[] = [
  { value: 'accounts', label: 'Comptes' },
  { value: 'revenue', label: 'CA HT' },
];

const GRAIN_LABELS: Readonly<Record<RevenuePaymentModeGrain, string>> = {
  week: 'Semaines',
  month: 'Mois',
};

export const PAYMENT_MODE_GRAIN_OPTIONS: readonly (FoldViewToggleOption & {
  readonly value: RevenuePaymentModeGrain;
})[] = REVENUE_PAYMENT_MODE_GRAINS.map((value) => ({ value, label: GRAIN_LABELS[value] }));

export interface PaymentModeRow {
  readonly key: RevenuePaymentMode;
  readonly label: string;
  readonly accounts: string;
  readonly accountsPercent: string;
  readonly revenue: string;
  readonly revenuePercent: string;
  readonly delta: string;
}

/** Le tableau de la période : chaque mode, ses comptes et son CA, avec leurs parts. */
export function paymentModeRowsOf(view: RevenuePaymentModesView): readonly PaymentModeRow[] {
  const { current, previous } = view;
  return current.shares.map((share) => ({
    key: share.mode,
    label: PAYMENT_MODE_LABELS[share.mode],
    accounts: String(share.accounts),
    accountsPercent: percentOf(share.accounts, current.accounts),
    revenue: formatCents(share.revenueHtCents),
    revenuePercent: percentOf(share.revenueHtCents, current.revenueHtCents),
    delta: deltaOf(share.revenueHtCents, shareOf(previous, share.mode)?.revenueHtCents ?? 0).label,
  }));
}

/** Une barre du graphe : son nom, et la période et la mesure qu'elle montre. */
interface ModeBar {
  readonly label: string;
  readonly period: RevenuePaymentModePeriod;
  readonly measure: PaymentModeMeasure;
}

/**
 * **La période en deux barres à 100 %**, comptes au-dessus du CA : l'écart entre
 * les deux dit quels modes pèsent plus que leur nombre. Sans vente, pas de
 * graphe : une barre vide ferait croire à une part.
 */
export function paymentModesOption(view: RevenuePaymentModesView): EChartsOption | null {
  const { current } = view;
  if (current.accounts === 0) {
    return null;
  }
  // L'axe vertical d'ECharts se lit de bas en haut : le CA d'abord met les comptes au-dessus.
  const bars: readonly ModeBar[] = [
    { label: 'CA HT', period: current, measure: 'revenue' },
    { label: 'Comptes', period: current, measure: 'accounts' },
  ];
  return {
    ...sharedOption(bars),
    // Les parts sont écrites dans les barres : une graduation les répéterait.
    xAxis: { type: 'value', max: PERCENT, show: false },
    yAxis: { type: 'category', data: bars.map((one) => one.label) },
    series: seriesOf(bars, true),
  };
}

/** **L'évolution** : une barre à 100 % par semaine ou par mois, dans la mesure choisie. */
export function paymentModesTrendOption(
  view: RevenuePaymentModesTrendView,
  measure: PaymentModeMeasure,
  percents: boolean,
): EChartsOption | null {
  if (view.bars.every((period) => period.accounts === 0)) {
    return null;
  }
  const { labels } = bucketAxis(
    view.bars.map((period) => period.from),
    view.grain,
  );
  const bars = view.bars.map((period, index): ModeBar => ({
    label:
      index === view.bars.length - 1 ? `${labels[index] ?? ''}\nen cours` : (labels[index] ?? ''),
    period,
    measure,
  }));
  return {
    ...sharedOption(bars),
    xAxis: { type: 'category', data: bars.map((one) => one.label) },
    yAxis: percentAxis(),
    series: seriesOf(bars, percents),
  };
}

const PERCENT = 100;

function percentAxis() {
  return { type: 'value' as const, max: PERCENT, axisLabel: { formatter: '{value} %' } };
}

function sharedOption(bars: readonly ModeBar[]): EChartsOption {
  return {
    legend: { show: true, top: 0 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const first = Array.isArray(params) ? params[0] : params;
        const hovered = bars[first?.dataIndex ?? -1];
        return hovered === undefined ? '' : tooltipOf(hovered);
      },
    },
  };
}

/** Les nombres exacts, comptes ET CA : la barre ne montre qu'une part à la fois. */
export function tooltipOf({ label, period }: Pick<ModeBar, 'label' | 'period'>): string {
  if (period.accounts === 0) {
    return `${label.replace('\n', ' — ')}<br/>Aucune vente`;
  }
  const lines = period.shares
    .filter((share) => share.accounts > 0 || share.revenueHtCents > 0)
    .map(
      (share) =>
        `${PAYMENT_MODE_LABELS[share.mode]} : ${accountsLabel(share.accounts)} ` +
        `(${percentOf(share.accounts, period.accounts)}), ${formatCents(share.revenueHtCents)} HT ` +
        `(${percentOf(share.revenueHtCents, period.revenueHtCents)})`,
    );
  return [label.replace('\n', ' — '), ...lines].join('<br/>');
}

function accountsLabel(count: number): string {
  return `${String(count)} compte${count > 1 ? 's' : ''}`;
}

/** Sous cette part, le pourcentage ne tient pas dans son morceau de barre. */
const LABEL_FLOOR = 8;

function seriesOf(bars: readonly ModeBar[], percents: boolean): BarSeriesOption[] {
  return REVENUE_PAYMENT_MODES.filter((mode) => bars.some((one) => partOf(one, mode) > 0)).map(
    (mode) => ({
      name: PAYMENT_MODE_LABELS[mode],
      type: 'bar',
      stack: 'modes',
      barMaxWidth: 44,
      itemStyle: { color: PAYMENT_MODE_COLORS[mode] },
      label: {
        show: percents,
        color: '#ffffff',
        fontSize: 11,
        formatter: ({ value }) =>
          typeof value === 'number' && value >= LABEL_FLOOR ? `${String(Math.round(value))} %` : '',
      },
      data: bars.map((one) => partOf(one, mode)),
    }),
  );
}

/** La part d'un mode dans sa barre, de 0 à 100. */
function partOf({ period, measure }: ModeBar, mode: RevenuePaymentMode): number {
  const share = shareOf(period, mode);
  const [part, total] =
    measure === 'accounts'
      ? [share?.accounts ?? 0, period.accounts]
      : [share?.revenueHtCents ?? 0, period.revenueHtCents];
  return total === 0 ? 0 : (part / total) * PERCENT;
}

function shareOf(
  period: RevenuePaymentModePeriod,
  mode: RevenuePaymentMode,
): RevenuePaymentModeShare | undefined {
  return period.shares.find((share) => share.mode === mode);
}
