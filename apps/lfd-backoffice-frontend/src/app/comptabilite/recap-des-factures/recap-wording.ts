import {
  BILLING_RHYTHM_KIND_LABELS,
  type InvoiceRecapPaymentMeans,
  type InvoiceRecapRowView,
} from '@lfd/contracts';

const MEANS_LABELS: Readonly<Record<InvoiceRecapPaymentMeans, string>> = {
  sepa_debit: 'Prélèvement SEPA',
  card: 'Carte bancaire',
  bank_transfer: 'Virement',
  none: 'Prélèvement — sans mandat',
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

/** « Mensuel : du 1er au 30 septembre 2026 ». */
export function cyclePeriodLine(period: {
  readonly mode: keyof typeof BILLING_RHYTHM_KIND_LABELS;
  readonly label: string;
}): string {
  return `${BILLING_RHYTHM_KIND_LABELS[period.mode]} : ${period.label}`;
}

/** Le badge du règlement — réglée sauf signal contraire. */
export function settlementBadge(row: InvoiceRecapRowView): {
  readonly label: string;
  readonly variant: 'success' | 'warning' | 'alert' | 'neutral';
} {
  switch (row.settlement) {
    case 'paid':
      return { label: 'Réglée', variant: 'success' };
    case 'awaiting':
      return { label: 'Virement attendu', variant: 'neutral' };
    case 'not_applicable':
      return { label: '—', variant: 'neutral' };
    case 'unpaid':
      return {
        label:
          row.unpaidReason === 'bank_return'
            ? 'Impayée — rejet bancaire'
            : 'Impayée — virement en retard',
        variant: 'alert',
      };
  }
}
