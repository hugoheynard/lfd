import type { InvoiceRecapPaymentMeans, InvoiceRecapRowView } from '@lfd/backoffice-contracts';

/** Le moyen choisi au filtre : un moyen figé, ou l'avoir, lu sur `kind` et non sur `none`. */
export type RecapMeansFilter = InvoiceRecapPaymentMeans | 'credit_note' | 'all';
export type RecapStateFilter = 'all' | 'paid' | 'unpaid';

/** Les filtres de l'écran ; une borne vide ne filtre pas. */
export interface RecapFilters {
  /** `AAAA-MM-JJ`, inclus ; `''` sans borne. */
  readonly from: string;
  /** `AAAA-MM-JJ`, inclus ; `''` sans borne. */
  readonly to: string;
  readonly means: RecapMeansFilter;
  readonly state: RecapStateFilter;
  readonly client: string;
}

export const NO_FILTERS: RecapFilters = {
  from: '',
  to: '',
  means: 'all',
  state: 'all',
  client: '',
};

export const MEANS_FILTER_OPTIONS: readonly { value: RecapMeansFilter; label: string }[] = [
  { value: 'all', label: 'Tous les moyens' },
  { value: 'sepa_debit', label: 'Prélèvement SEPA' },
  { value: 'card', label: 'Carte bancaire' },
  { value: 'bank_transfer', label: 'Virement' },
  { value: 'none', label: 'Prélèvement sans mandat' },
  { value: 'credit_note', label: 'Avoir' },
];

export const STATE_FILTER_OPTIONS: readonly { value: RecapStateFilter; label: string }[] = [
  { value: 'all', label: 'Toutes' },
  { value: 'paid', label: 'Payées' },
  { value: 'unpaid', label: 'Impayées' },
];

/** Les paramètres de l'adresse qui portent les filtres. */
export const RECAP_PARAMS = {
  from: 'du',
  to: 'au',
  means: 'moyen',
  state: 'etat',
  client: 'client',
} as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function oneOf<T extends string>(
  options: readonly { value: T }[],
  raw: string | null,
  fallback: T,
): T {
  return options.find((option) => option.value === raw)?.value ?? fallback;
}

/** Lit les filtres d'une adresse ; une valeur inconnue retombe sur « tout ». */
export function filtersFromParams(get: (name: string) => string | null): RecapFilters {
  const dayOf = (raw: string | null): string => (raw !== null && DAY.test(raw) ? raw : '');
  return {
    from: dayOf(get(RECAP_PARAMS.from)),
    to: dayOf(get(RECAP_PARAMS.to)),
    means: oneOf(MEANS_FILTER_OPTIONS, get(RECAP_PARAMS.means), 'all'),
    state: oneOf(STATE_FILTER_OPTIONS, get(RECAP_PARAMS.state), 'all'),
    client: get(RECAP_PARAMS.client) ?? '',
  };
}

/** Les paramètres d'adresse des filtres ; `null` retire un filtre neutre de l'adresse. */
export function paramsOfFilters(filters: RecapFilters): Record<string, string | null> {
  const orNull = (value: string, neutral: string): string | null =>
    value === neutral ? null : value;
  return {
    [RECAP_PARAMS.from]: orNull(filters.from, ''),
    [RECAP_PARAMS.to]: orNull(filters.to, ''),
    [RECAP_PARAMS.means]: orNull(filters.means, 'all'),
    [RECAP_PARAMS.state]: orNull(filters.state, 'all'),
    [RECAP_PARAMS.client]: orNull(filters.client.trim(), ''),
  };
}

function matchesMeans(row: InvoiceRecapRowView, means: RecapMeansFilter): boolean {
  if (means === 'all') return true;
  if (means === 'credit_note') return row.kind === 'credit_note';
  return row.kind !== 'credit_note' && row.paymentMeans === means;
}

function matchesClient(row: InvoiceRecapRowView, client: string): boolean {
  const needle = client.trim().toLocaleLowerCase('fr');
  if (needle === '') return true;
  return [row.clientName ?? '', row.legalName].some((name) =>
    name.toLocaleLowerCase('fr').includes(needle),
  );
}

export function matchesFilters(row: InvoiceRecapRowView, filters: RecapFilters): boolean {
  return (
    (filters.from === '' || row.issuedOn >= filters.from) &&
    (filters.to === '' || row.issuedOn <= filters.to) &&
    matchesMeans(row, filters.means) &&
    (filters.state === 'all' || row.settlement === filters.state) &&
    matchesClient(row, filters.client)
  );
}

/** La pièce la plus récente en haut : jour d'émission décroissant, puis numéro décroissant. */
export function newestFirst(a: InvoiceRecapRowView, b: InvoiceRecapRowView): number {
  if (a.issuedOn !== b.issuedOn) return a.issuedOn < b.issuedOn ? 1 : -1;
  if (a.number === b.number) return 0;
  return a.number < b.number ? 1 : -1;
}

/**
 * Les totaux des pièces affichées — une somme de montants servis, avec la
 * règle du serveur (`recapTotalsOf`) : net = factures − avoirs, impayé = TTC
 * des pièces `unpaid`.
 */
export function recapTotalsOf(rows: readonly InvoiceRecapRowView[]): {
  readonly count: number;
  readonly netTtcCents: number;
  readonly unpaidTtcCents: number;
} {
  return rows.reduce(
    (totals, row) => ({
      count: totals.count + 1,
      netTtcCents:
        totals.netTtcCents + (row.kind === 'credit_note' ? -row.totalTtcCents : row.totalTtcCents),
      unpaidTtcCents: totals.unpaidTtcCents + (row.settlement === 'unpaid' ? row.totalTtcCents : 0),
    }),
    { count: 0, netTtcCents: 0, unpaidTtcCents: 0 },
  );
}

/** `2026-10` → `factures-2610.zip`, le nom que le serveur donne au zip d'un mois. */
export function archiveFileName(month: string): string {
  return `factures-${month.slice(2, 4)}${month.slice(5, 7)}.zip`;
}
