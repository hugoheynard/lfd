import {
  REVENUE_GRAINS,
  REVENUE_PERIODS,
  type RevenueClientele,
  type RevenueFulfillment,
  type RevenueGrain,
  type RevenuePeriodKey,
  type RevenueActivityShare,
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

/** « 2026-12-11 » → « 11/12 ». */
export function shortDay(day: string): string {
  return day.slice(5).split('-').reverse().join('/');
}

/** Le titre du cumul, qui nomme ce à quoi la période se compare. */
export const PROGRESS_TITLES: Readonly<Record<RevenuePeriodKey, string>> = {
  month: 'Où en est-on par rapport au mois d’avant ?',
  '30': 'Où en est-on par rapport aux 30 jours d’avant ?',
  '90': 'Où en est-on par rapport aux 90 jours d’avant ?',
  '365': 'Où en est-on par rapport aux 12 mois d’avant ?',
};

const THOUSAND = 1_000;
const MILLION = 1_000_000;

/**
 * Un montant assez court pour tenir sur une barre : « 950 € », « 4,1 k€ »,
 * « 1,2 M€ ». Rien pour zéro : une rangée de « 0 € » ne dirait rien de plus que
 * l'absence de barre. Le montant exact est dans l'infobulle.
 */
export function shortEuros(euros: number): string {
  const rounded = Math.round(euros);
  if (rounded === 0) {
    return '';
  }
  // 999 960 € s'arrondirait à « 1 000 k€ » : il passe au million.
  if (rounded >= MILLION - THOUSAND / 20) {
    return `${oneDecimal(rounded / MILLION)} M€`;
  }
  return rounded >= THOUSAND ? `${oneDecimal(rounded / THOUSAND)} k€` : `${String(rounded)} €`;
}

function oneDecimal(value: number): string {
  return value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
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
  /** Le CA HT brut, pour l'anneau : l'angle se calcule sur le nombre, pas sur le texte. */
  readonly revenueHtCents: number;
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
    revenueHtCents: share.revenueHtCents,
    percent: percentOf(share.revenueHtCents, totalHtCents),
    delta: deltaOf(share.revenueHtCents, share.previousRevenueHtCents),
  }));
}

/**
 * Le CA par activité : ses libellés viennent du serveur (les familles se
 * règlent), et les pourcentages se lisent sur le **CA pro** — la somme des
 * parts, puisque les particuliers n'y sont pas — et non sur le total.
 */
export function activityRowsOf(
  shares: readonly RevenueActivityShare[],
  proHtCents: number,
): readonly ShareRow[] {
  const labels = Object.fromEntries(shares.map((share) => [share.key, share.label]));
  return shareRowsOf(shares, labels, proHtCents);
}

/** Le CA pro : la somme des parts par activité. */
export function proRevenueHtCents(shares: readonly RevenueActivityShare[]): number {
  return shares.reduce((sum, share) => sum + share.revenueHtCents, 0);
}

/** La part d'un total ; un tiret quand il n'y a rien à partager. */
export function percentOf(part: number, total: number): string {
  return total === 0 ? '—' : `${String(Math.round((part / total) * 100))} %`;
}

const MONTH_TITLE = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** « 2026-11 » → « novembre 2026 ». */
export function monthLabel(month: string): string {
  return MONTH_TITLE.format(new Date(`${month}-01T00:00:00Z`));
}

const MONTHS_IN_YEAR = 12;

/** « 2026-01 », -1 → « 2025-12 ». */
export function shiftMonth(month: string, delta: number): string {
  const [year, index] = month.split('-').map(Number) as [number, number];
  const total = year * MONTHS_IN_YEAR + (index - 1) + delta;
  const shiftedYear = Math.floor(total / MONTHS_IN_YEAR);
  const shiftedIndex = (total % MONTHS_IN_YEAR) + 1;
  return `${shiftedYear}-${String(shiftedIndex).padStart(2, '0')}`;
}
