import type { InvoiceRecapRowView, InvoiceUnpaidMotive } from '@lfd/backoffice-contracts';

import { byLine } from './recap-wording';

const MOTIVE_LABELS: Readonly<Record<InvoiceUnpaidMotive, string>> = {
  bank_rejection: 'Rejet bancaire',
  client_unreachable: 'Client injoignable',
  delivery_dispute: 'Litige sur la livraison',
  other: 'Autre',
};

/** Les motifs d'un impayé, dans l'ordre où ils se proposent. */
const MOTIVES: readonly InvoiceUnpaidMotive[] = [
  'bank_rejection',
  'client_unreachable',
  'delivery_dispute',
  'other',
];
export const MOTIVE_OPTIONS = MOTIVES.map((value) => ({ value, label: MOTIVE_LABELS[value] }));

/**
 * Le geste de règlement qu'une ligne offre ; `null` : aucun.
 *
 * Seule une déclaration se retire. Un rejet bancaire ou une carte non réglée
 * n'en est pas une : la facture se déclare alors payée, quand l'argent est venu
 * autrement.
 */
export type SettlementGesture = 'unpaid' | 'withdrawn' | 'paid';

export function settlementGestureOf(row: InvoiceRecapRowView): SettlementGesture | null {
  if (row.settlement === 'unpaid') return row.unpaidReason === 'declared' ? 'withdrawn' : 'paid';
  return row.settlement === 'paid' && row.acquitted !== true ? 'unpaid' : null;
}

/** « FA-… déclarée payée… » : ce que la relecture dit, pas ce qu'on attendait du geste. */
export function gestureOutcome(
  gesture: Exclude<SettlementGesture, 'unpaid'>,
  number: string,
  after: InvoiceRecapRowView | undefined,
): string {
  if (gesture === 'paid') return `${number} déclarée payée, inscrit à l’historique`;
  return after?.settlement === 'unpaid'
    ? `${number} : déclaration retirée. Elle reste impayée, pour une autre raison.`
    : `${number} repasse en payée, inscrit à l’historique`;
}

/** Une ligne de l'historique d'une pièce. */
export interface HistoryEntry {
  readonly at: string;
  readonly what: string;
  readonly who: string;
}

function declarationWords(entry: InvoiceRecapRowView['declarations'][number]): string {
  switch (entry.state) {
    case 'paid':
      return 'Déclarée payée';
    case 'withdrawn':
      return 'Déclaration d’impayé retirée';
    case 'unpaid': {
      const motive = entry.reason ?? null;
      return motive === null ? 'Déclarée impayée' : `Déclarée impayée : ${MOTIVE_LABELS[motive]}`;
    }
  }
}

/** Les déclarations et les téléchargements d'une pièce, le plus récent d'abord. */
export function historyOf(row: InvoiceRecapRowView): readonly HistoryEntry[] {
  const entries = [
    ...row.declarations.map((entry) => ({
      at: entry.at,
      what: declarationWords(entry),
      who: byLine(entry),
    })),
    ...row.downloads.map((entry) => ({
      at: entry.at,
      what: 'PDF téléchargé',
      who: byLine(entry),
    })),
  ];
  return entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
