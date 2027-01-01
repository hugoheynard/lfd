import type { InvoiceRecapSummaryView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { piecesLine, settledShare, shareBars } from './recap-summary-wording';

const summary = (overrides: Partial<InvoiceRecapSummaryView> = {}): InvoiceRecapSummaryView => ({
  invoiceCount: 14,
  creditNoteCount: 0,
  netTtcCents: 10_000,
  settledTtcCents: 9_700,
  unpaidTtcCents: 300,
  unpaidCount: 1,
  shares: [],
  ...overrides,
});

describe('piecesLine', () => {
  it('accorde les pièces, et dit le mois vide', () => {
    expect(piecesLine(summary())).toBe('14 factures, 0 avoir');
    expect(piecesLine(summary({ invoiceCount: 1, creditNoteCount: 2 }))).toBe(
      '1 facture, 2 avoirs',
    );
    expect(piecesLine(summary({ invoiceCount: 0 }))).toBe('aucune pièce');
  });
});

describe('settledShare', () => {
  it('se rapporte au net', () => {
    expect(settledShare(summary())).toBe('97 % du net');
  });

  it('se tait sur un net nul ou négatif, et sur un encaissé négatif', () => {
    expect(settledShare(summary({ netTtcCents: 0, settledTtcCents: 0 }))).toBeNull();
    expect(settledShare(summary({ netTtcCents: -500, settledTtcCents: -500 }))).toBeNull();
    expect(settledShare(summary({ settledTtcCents: -100 }))).toBeNull();
  });
});

describe('shareBars', () => {
  it('rapporte chaque moyen aux factures ; l’avoir n’a pas de pourcentage', () => {
    const bars = shareBars(
      summary({
        shares: [
          { kind: 'bank_transfer', totalTtcCents: 7_500 },
          { kind: 'card', totalTtcCents: 2_500 },
          { kind: 'credit_note', totalTtcCents: -1_000 },
        ],
      }),
    );
    expect(bars.map(({ label, percent }) => [label, percent])).toEqual([
      ['Virement', '75 %'],
      ['Carte bancaire', '25 %'],
      ['Avoir', null],
    ]);
  });
});
