import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PICK_ALL, PICK_NONE, pickedIds, quickPicksOf, selectionTotals } from './recap-selection';
import { NO_CYCLE } from './recap-wording';

/** Des jours seulement comparés entre eux. */
function row(overrides: Partial<InvoiceRecapRowView> & { invoiceId: string }): InvoiceRecapRowView {
  return {
    number: `FA-CRZ-2026-0000${overrides.invoiceId}`,
    kind: 'invoice',
    clientName: 'Le Bistrot',
    legalName: 'Port SARL',
    issuedOn: '2026-10-01',
    periodLabel: null,
    totalTtcCents: 10_000,
    paymentMeans: 'sepa_debit',
    cycle: null,
    settlement: 'paid',
    unpaidReason: null,
    declarations: [],
    fileName: 'x.pdf',
    downloads: [],
    documentAvailable: true,
    ...overrides,
  };
}

const lot = (code: string) => ({ code, periods: [], collectionDay: null });

const ROWS = [
  row({ invoiceId: 'a', cycle: lot('PRL-1') }),
  row({ invoiceId: 'b', cycle: lot('PRL-2') }),
  row({ invoiceId: 'c' }),
  row({ invoiceId: 'd', kind: 'credit_note', totalTtcCents: 2_500 }),
  // Sans PDF : le zip entier serait refusé si elle se cochait.
  row({ invoiceId: 'e', cycle: lot('PRL-3'), documentAvailable: false }),
];

describe('la sélection rapide', () => {
  it('propose tout, sans lot, chaque lot qui se coche, et rien', () => {
    expect(quickPicksOf(ROWS).map(({ label }) => label)).toEqual([
      'Toutes les factures affichées',
      'Sans lot de prélèvement',
      'Lot PRL-1',
      'Lot PRL-2',
      'Aucune',
    ]);
  });

  it('coche ce qu’elle dit, jamais une pièce sans PDF', () => {
    expect([...pickedIds(ROWS, PICK_ALL)]).toEqual(['a', 'b', 'c', 'd']);
    expect([...pickedIds(ROWS, NO_CYCLE)]).toEqual(['c', 'd']);
    expect([...pickedIds(ROWS, 'PRL-2')]).toEqual(['b']);
    expect([...pickedIds(ROWS, 'PRL-3')]).toEqual([]);
    expect([...pickedIds(ROWS, PICK_NONE)]).toEqual([]);
  });
});

describe('selectionTotals', () => {
  it('compte les pièces cochées ; un avoir se retranche', () => {
    expect(selectionTotals(ROWS, new Set(['a', 'd']))).toMatchObject({
      count: 2,
      netTtcCents: 7_500,
    });
    expect(selectionTotals(ROWS, new Set())).toMatchObject({ count: 0, netTtcCents: 0 });
  });
});
