import { BILLING_RHYTHM_KIND_LABELS } from '@lfd/contracts';
import type {
  InvoiceRecapCycleView,
  InvoiceRecapPaymentMeans,
  InvoiceRecapRowView,
} from '@lfd/backoffice-contracts';

const MEANS_LABELS: Readonly<Record<InvoiceRecapPaymentMeans, string>> = {
  sepa_debit: 'Prélèvement SEPA',
  card: 'Carte bancaire',
  bank_transfer: 'Virement',
  none: 'Prélèvement sans mandat',
};

/** Le moyen de paiement d'une ligne ; un avoir n'appelle aucun paiement. */
export function meansLabel(row: InvoiceRecapRowView): string {
  return row.kind === 'credit_note' ? 'Avoir — aucun paiement' : MEANS_LABELS[row.paymentMeans];
}

/** `2026-09` → `2026-10`, ou `2026-08` pour `step = -1`. */
export function shiftMonth(month: string, step: number): string {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number];
  const index = year * 12 + (monthNumber - 1) + step;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** L'infobulle d'un lot : la période de chaque rythme qu'il encaisse. */
export function cycleTitle(cycle: InvoiceRecapCycleView): string {
  return cycle.periods.map(cyclePeriodLine).join(' · ');
}

/** « Mensuel : du 1er au 30 septembre 2026 ». */
function cyclePeriodLine(period: {
  readonly mode: keyof typeof BILLING_RHYTHM_KIND_LABELS;
  readonly label: string;
}): string {
  return `${BILLING_RHYTHM_KIND_LABELS[period.mode]} : ${period.label}`;
}

/** Le badge du règlement — réglée sauf signal contraire. */
export function settlementBadge(row: InvoiceRecapRowView): {
  readonly label: string;
  readonly variant: 'success' | 'alert' | 'neutral';
} {
  switch (row.settlement) {
    case 'paid':
      return { label: 'Payée', variant: 'success' };
    case 'not_applicable':
      return { label: '—', variant: 'neutral' };
    case 'unpaid':
      return {
        label: row.unpaidReason === 'bank_return' ? 'Impayée — rejet bancaire' : 'Impayée',
        variant: 'alert',
      };
  }
}

/** « 2 déc. 2026, 09:14 ». */
export function whenLabel(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  }).format(new Date(iso));
}

/** « par Léa Martin le 2 déc. 2026, 09:14 » ; un auteur que l'annuaire ne connaît plus reste anonyme. */
export function byLine(entry: { readonly byName: string | null; readonly at: string }): string {
  return `par ${entry.byName ?? 'un membre du staff'} le ${whenLabel(entry.at)}`;
}

/** La clé de regroupement d'un lot de prélèvement ; les pièces sans lot se groupent sous « — ». */
export const NO_CYCLE = '—';
export function cycleKey(row: InvoiceRecapRowView): string {
  return row.cycle?.code ?? NO_CYCLE;
}
