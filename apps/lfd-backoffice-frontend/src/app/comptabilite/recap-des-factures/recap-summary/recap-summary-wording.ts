import type { InvoiceRecapShareKind, InvoiceRecapSummaryView } from '@lfd/backoffice-contracts';

const SHARE_LABELS: Readonly<Record<InvoiceRecapShareKind, string>> = {
  bank_transfer: 'Virement',
  sepa_debit: 'Prélèvement SEPA',
  none: 'Prélèvement sans mandat',
  card: 'Carte bancaire',
  credit_note: 'Avoir',
};

/** Au téléphone, deux colonnes : les libellés longs s'y coupent. */
const COMPACT_LABELS: Readonly<Partial<Record<InvoiceRecapShareKind, string>>> = {
  none: 'Sans mandat',
  sepa_debit: 'SEPA',
  card: 'Carte',
};

export function compactLabel(share: ShareBar): string {
  return COMPACT_LABELS[share.kind] ?? share.label;
}

/** Une part de la répartition ; `percent` à `null` : pas de segment dans la barre. */
export interface ShareBar {
  readonly kind: InvoiceRecapShareKind;
  readonly label: string;
  readonly cents: number;
  readonly percent: string | null;
}

const percentOf = (part: number, whole: number): string =>
  `${String(Math.round((part / whole) * 100))} %`;

/** « 14 factures, 0 avoir ». */
export function piecesLine({ invoiceCount, creditNoteCount }: InvoiceRecapSummaryView): string {
  if (invoiceCount + creditNoteCount === 0) return 'aucune pièce';
  const invoices = `${String(invoiceCount)} facture${invoiceCount > 1 ? 's' : ''}`;
  return `${invoices}, ${String(creditNoteCount)} avoir${creditNoteCount > 1 ? 's' : ''}`;
}

/**
 * « 97 % du net » ; `null` quand la part ne veut rien dire : un net nul ou
 * négatif, ou un encaissé négatif (une facture impayée déjà créditée).
 */
export function settledShare(summary: InvoiceRecapSummaryView): string | null {
  const { netTtcCents, settledTtcCents } = summary;
  if (netTtcCents <= 0 || settledTtcCents < 0) return null;
  return `${percentOf(settledTtcCents, netTtcCents)} du net`;
}

/**
 * Les parts, dans l'ordre du serveur. Le pourcentage se rapporte aux factures :
 * un avoir est négatif, il n'a ni segment ni pourcentage.
 */
export function shareBars({ shares }: InvoiceRecapSummaryView): readonly ShareBar[] {
  const weight = shares.reduce((sum, share) => sum + Math.max(share.totalTtcCents, 0), 0);
  return shares.map(({ kind, totalTtcCents }) => ({
    kind,
    label: SHARE_LABELS[kind],
    cents: totalTtcCents,
    percent: totalTtcCents > 0 ? percentOf(totalTtcCents, weight) : null,
  }));
}
