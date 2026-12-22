import type {
  ClosureInvoicePaymentView,
  ClosureInvoiceRowView,
  ClosureInvoiceStatusView,
  InvoiceNoticeHoldView,
} from '@lfd/backoffice-contracts';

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

type StatusVariant = (typeof STATUS_VARIANTS)[ClosureInvoiceStatusView];

/**
 * **Comment la facture se règle**, en badge (Hugo, 2026-12-15) : c'est ce
 * qu'on cherche d'abord. Un prélèvement sans mandat ne partira pas au lot : il
 * se voit comme un manque, pas comme un prélèvement. `null` : inconnu.
 */
export function paymentBadgeOf(payment: ClosureInvoicePaymentView | null | undefined): {
  readonly label: string;
  readonly variant: 'accent' | 'alert' | 'neutral' | 'info';
} | null {
  switch (payment?.means) {
    case undefined:
      return null;
    case 'bank_transfer':
      return { label: 'Virement', variant: 'info' };
    case 'card':
      return { label: 'Carte bancaire', variant: 'info' };
    case 'nothing_due':
      return { label: 'Rien à payer', variant: 'neutral' };
    case 'sepa_debit':
      return payment?.mandateReference === null
        ? { label: 'Prélèvement · mandat manquant', variant: 'alert' }
        : { label: 'Prélèvement', variant: 'accent' };
  }
}

/**
 * Une facture émise dont l'e-mail est retenu (plan § 14.5) : émise hors du
 * mode automatique, elle attend « Envoyer aux clients » ; une demande perdue
 * reste visible.
 */
export const NOTICE_LABELS: Readonly<Record<InvoiceNoticeHoldView, string>> = {
  held: 'Émise · pas envoyée',
  send_requested: 'Envoi demandé, pas encore parti',
};

export const NOTICE_VARIANTS: Readonly<Record<InvoiceNoticeHoldView, StatusVariant>> = {
  held: 'warning',
  send_requested: 'info',
};

/** Le badge de statut : celui de la retenue d'e-mail l'emporte sur « Émise ». */
export function statusBadgeOf(row: Pick<ClosureInvoiceRowView, 'status' | 'notice'>): {
  readonly label: string;
  readonly variant: StatusVariant;
} {
  if (row.status === 'issued' && row.notice !== null) {
    return { label: NOTICE_LABELS[row.notice], variant: NOTICE_VARIANTS[row.notice] };
  }
  return { label: STATUS_LABELS[row.status], variant: STATUS_VARIANTS[row.status] };
}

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
