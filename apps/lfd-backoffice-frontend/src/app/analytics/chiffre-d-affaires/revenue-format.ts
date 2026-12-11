import {
  REVENUE_GRAINS,
  REVENUE_PERIODS,
  type RevenueClientele,
  type RevenueFulfillment,
  type RevenueGrain,
  type RevenuePeriodKey,
  type RevenueShare,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import type { FoldViewToggleOption } from 'fold-ng';

const PERIOD_LABELS: Readonly<Record<RevenuePeriodKey, string>> = {
  month: 'Ce mois',
  '30': '30 jours',
  '90': '90 jours',
  '365': '12 mois',
};

export const REVENUE_PERIOD_OPTIONS: readonly FoldViewToggleOption[] = REVENUE_PERIODS.map(
  (value) => ({ value, label: PERIOD_LABELS[value] }),
);

export function revenuePeriodOf(value: string): RevenuePeriodKey | null {
  return REVENUE_PERIODS.find((period) => period === value) ?? null;
}

const GRAIN_LABELS: Readonly<Record<RevenueGrain, string>> = {
  day: 'Jours',
  week: 'Semaines',
  month: 'Mois',
};

export const REVENUE_GRAIN_OPTIONS: readonly FoldViewToggleOption[] = REVENUE_GRAINS.map(
  (value) => ({ value, label: GRAIN_LABELS[value] }),
);

export function revenueGrainOf(value: string): RevenueGrain | null {
  return REVENUE_GRAINS.find((grain) => grain === value) ?? null;
}

/** « 2026-12-11 » → « 11/12/2026 ». */
export function dayLabel(day: string): string {
  return day.split('-').reverse().join('/');
}

/** Une évolution, mise en mots ; le sens est dans le signe, la couleur ne fait que l'appuyer. */
export interface Delta {
  readonly label: string;
  readonly tone: 'up' | 'down' | 'flat';
}

/**
 * L'évolution d'une période à l'autre. Sans rien avant, un pourcentage n'a pas
 * de sens : on le dit au lieu d'afficher « +100 % ».
 */
export function deltaOf(current: number | null, previous: number | null): Delta {
  if (current === null || previous === null || previous === 0) {
    return { label: 'Rien à comparer', tone: 'flat' };
  }
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent === 0) {
    return { label: 'Stable', tone: 'flat' };
  }
  return percent > 0
    ? { label: `+${percent.toLocaleString('fr-FR')} %`, tone: 'up' }
    : { label: `−${Math.abs(percent).toLocaleString('fr-FR')} %`, tone: 'down' };
}

export const CLIENTELE_LABELS: Readonly<Record<RevenueClientele, string>> = {
  pro: 'Professionnels',
  public: 'Particuliers',
  unknown: 'Non renseignée',
};

export const FULFILLMENT_LABELS: Readonly<Record<RevenueFulfillment, string>> = {
  pickup: 'Retrait',
  delivery: 'Livraison',
};

/** Une ligne de ventilation, déjà mise en mots. */
export interface ShareRow {
  readonly key: string;
  readonly label: string;
  readonly orders: string;
  readonly revenue: string;
  readonly percent: string;
  readonly delta: Delta;
}

/** `totalHtCents` est le total servi : l'écran ne refait pas la somme des parts. */
export function shareRowsOf<Key extends string>(
  shares: readonly RevenueShare<Key>[],
  labels: Readonly<Record<Key, string>>,
  totalHtCents: number,
): readonly ShareRow[] {
  return shares.map((share) => ({
    key: share.key,
    label: labels[share.key],
    orders: String(share.orders),
    revenue: formatCents(share.revenueHtCents),
    percent: percentOf(share.revenueHtCents, totalHtCents),
    delta: deltaOf(share.revenueHtCents, share.previousRevenueHtCents),
  }));
}

/** La part d'un total ; un tiret quand il n'y a rien à partager. */
export function percentOf(part: number, total: number): string {
  return total === 0 ? '—' : `${String(Math.round((part / total) * 100))} %`;
}
