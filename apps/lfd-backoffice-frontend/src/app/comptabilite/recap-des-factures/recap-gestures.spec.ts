import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { gestureOutcome, historyOf, settlementGestureOf } from './recap-gestures';

/** Des instants seulement comparés entre eux. */
function row(overrides: Partial<InvoiceRecapRowView> = {}): InvoiceRecapRowView {
  return {
    invoiceId: 'a',
    number: 'FA-1',
    kind: 'invoice',
    clientName: null,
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

describe('settlementGestureOf', () => {
  it('une facture payée se déclare impayée ; acquittée ou avoir, rien', () => {
    expect(settlementGestureOf(row())).toBe('unpaid');
    expect(settlementGestureOf(row({ acquitted: true }))).toBeNull();
    expect(
      settlementGestureOf(row({ kind: 'credit_note', settlement: 'not_applicable' })),
    ).toBeNull();
  });

  it('seule une déclaration se retire ; un rejet ou une carte se déclare payée', () => {
    const unpaid = (unpaidReason: InvoiceRecapRowView['unpaidReason']) =>
      settlementGestureOf(row({ settlement: 'unpaid', unpaidReason }));
    expect(unpaid('declared')).toBe('withdrawn');
    expect(unpaid('bank_return')).toBe('paid');
    expect(unpaid('card_unpaid')).toBe('paid');
  });
});

describe('gestureOutcome', () => {
  it('dit l’état relu : un rejet sous la déclaration garde la facture impayée', () => {
    expect(gestureOutcome('withdrawn', 'FA-1', row())).toContain('repasse en payée');
    expect(
      gestureOutcome(
        'withdrawn',
        'FA-1',
        row({ settlement: 'unpaid', unpaidReason: 'bank_return' }),
      ),
    ).toContain('reste impayée');
    expect(gestureOutcome('paid', 'FA-1', row())).toContain('déclarée payée');
  });
});

describe('historyOf', () => {
  it('mêle déclarations et téléchargements, le plus récent d’abord, motif compris', () => {
    const entries = historyOf(
      row({
        declarations: [
          { state: 'withdrawn', reason: null, byName: 'Léa', at: '2026-10-05T08:00:00.000Z' },
          {
            state: 'unpaid',
            reason: 'delivery_dispute',
            byName: 'Léa',
            at: '2026-10-02T08:00:00.000Z',
          },
          { state: 'unpaid', byName: null, at: '2026-10-01T08:00:00.000Z' },
        ],
        downloads: [{ byName: 'Tom', at: '2026-10-03T08:00:00.000Z' }],
      }),
    );
    expect(entries.map(({ what }) => what)).toEqual([
      'Déclaration d’impayé retirée',
      'PDF téléchargé',
      'Déclarée impayée : Litige sur la livraison',
      'Déclarée impayée',
    ]);
  });
});
