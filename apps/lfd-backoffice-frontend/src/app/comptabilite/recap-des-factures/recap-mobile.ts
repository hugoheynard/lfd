import type { InvoiceRecapPaymentMeans, InvoiceRecapRowView } from '@lfd/backoffice-contracts';

import { euros } from '../invoice-dossier-format';
import { NO_FILTERS, type RecapFilters, recapTotalsOf } from './recap-filters';

/** Le seuil de la maquette : au-dessous, des cartes et un panneau bas à la place du tableau. */
export const RECAP_NARROW = '(max-width: 899px)';

/** Les pièces d'un même jour d'émission, et leur net. */
export interface DayGroup {
  /** `AAAA-MM-JJ`. */
  readonly day: string;
  readonly netTtcCents: number;
  readonly rows: readonly InvoiceRecapRowView[];
}

/** Groupe des pièces déjà triées, sans changer leur ordre. */
export function byDay(rows: readonly InvoiceRecapRowView[]): readonly DayGroup[] {
  const days = [...new Set(rows.map((row) => row.issuedOn))];
  return days.map((day) => {
    const ofDay = rows.filter((row) => row.issuedOn === day);
    return { day, netTtcCents: recapTotalsOf(ofDay).netTtcCents, rows: ofDay };
  });
}

const SHORT_MEANS: Readonly<Record<InvoiceRecapPaymentMeans, string>> = {
  sepa_debit: 'Prélèvement SEPA',
  bank_transfer: 'Virement',
  none: 'Sans mandat',
  card: 'Carte',
};

/** « n° 27 · Virement » ; le numéro entier se lit dans le panneau. */
export function shortLine(row: InvoiceRecapRowView): string {
  const rank = /(\d+)$/u.exec(row.number)?.[1];
  const number = rank === undefined ? row.number : `n° ${String(Number(rank))}`;
  return row.kind === 'credit_note'
    ? `Avoir ${number}`
    : `${number} · ${SHORT_MEANS[row.paymentMeans]}`;
}

/** Ce qu'un lecteur d'écran dit d'une carte : « Sherpa, 812,04 €, payée ». */
export function cardLabel(row: InvoiceRecapRowView, state: string): string {
  const client = row.clientName ?? row.legalName;
  const told = row.settlement === 'not_applicable' ? 'avoir' : state.toLowerCase();
  return `${client}, ${euros(row.totalTtcCents)}, ${told}`;
}

/** Une pastille de filtre : un moyen, ou les impayées. */
export interface FilterChip {
  readonly key: string;
  readonly label: string;
  readonly means: RecapFilters['means'];
  readonly state: RecapFilters['state'];
}

export const FILTER_CHIPS: readonly FilterChip[] = [
  { key: 'all', label: 'Toutes', means: 'all', state: 'all' },
  { key: 'sepa', label: 'Prélèvement SEPA', means: 'sepa_debit', state: 'all' },
  { key: 'transfer', label: 'Virement', means: 'bank_transfer', state: 'all' },
  { key: 'none', label: 'Sans mandat', means: 'none', state: 'all' },
  { key: 'card', label: 'Carte', means: 'card', state: 'all' },
  { key: 'unpaid', label: 'Impayées', means: 'all', state: 'unpaid' },
];

/**
 * La pastille allumée ; `null` quand un filtre que le téléphone ne propose pas
 * est posé (un lot, des dates, venus d'un lien) : « Toutes » mentirait.
 */
export function activeChip(filters: RecapFilters): string | null {
  const { lot, from, to } = filters;
  if (lot !== NO_FILTERS.lot || from !== NO_FILTERS.from || to !== NO_FILTERS.to) return null;
  return (
    FILTER_CHIPS.find(({ means, state }) => means === filters.means && state === filters.state)
      ?.key ?? null
  );
}

/** Une pastille remplace tous les filtres, sauf la recherche. */
export function filtersOfChip(chip: FilterChip, client: string): RecapFilters {
  return { ...NO_FILTERS, client, means: chip.means, state: chip.state };
}
