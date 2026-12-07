import type { ClosureInvoiceRowView, ClosureInvoiceStatusView } from '@lfd/backoffice-contracts';

import { day } from '../../invoice-dossier-format';
import { POINTAGE_ORDER_BLOCKER_LABELS } from '../../pointage-wording';

export const STATUS_LABELS: Readonly<Record<ClosureInvoiceStatusView, string>> = {
  issued: 'Émise',
  to_issue: 'À émettre',
  retained: 'Retenue',
  period_quote: 'Devis de période',
  quote_shelved: 'Devis en attente de l’engagement',
};

export const STATUS_VARIANTS: Readonly<
  Record<ClosureInvoiceStatusView, 'success' | 'info' | 'warning' | 'neutral'>
> = {
  issued: 'success',
  to_issue: 'info',
  retained: 'warning',
  period_quote: 'neutral',
  quote_shelved: 'neutral',
};

/** Le jour de la ligne, dit avec ce qu'il est : réel, prévu, ou une limite. */
export function dayLabel(row: Pick<ClosureInvoiceRowView, 'day' | 'dayKind'>): string {
  if (row.day === null) {
    return '—';
  }
  const said = day(row.day);
  switch (row.dayKind) {
    case 'issued':
      return said;
    case 'planned':
      return `prévue le ${said}`;
    case 'before':
      return `à émettre avant le ${said}`;
    case 'shelved':
      return `rangé le ${said}`;
  }
}

/** Ce qui retient une facture, en clair : les manques de ses bons, du payeur, puis le refus rangé. */
export function reasonsOf(
  row: Pick<ClosureInvoiceRowView, 'orderBlockers' | 'payerBlockers' | 'retainedMessage'>,
): readonly string[] {
  return [
    ...row.orderBlockers.map((code) => POINTAGE_ORDER_BLOCKER_LABELS[code]),
    ...row.payerBlockers.map((blocker) => blocker.message),
    ...(row.retainedMessage === null ? [] : [row.retainedMessage]),
  ];
}
