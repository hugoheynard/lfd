import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { NO_FILTERS, NO_LOT } from './recap-filters';
import {
  activeChip,
  byDay,
  cardLabel,
  FILTER_CHIPS,
  filtersOfChip,
  shortLine,
} from './recap-mobile';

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

describe('byDay', () => {
  it('garde l’ordre, et retranche un avoir du total du jour', () => {
    const groups = byDay([
      row({ invoiceId: 'a', issuedOn: '2026-10-08' }),
      row({ invoiceId: 'b', issuedOn: '2026-10-08', kind: 'credit_note', totalTtcCents: 4_000 }),
      row({ invoiceId: 'c', issuedOn: '2026-10-01' }),
    ]);
    expect(groups.map(({ day, netTtcCents }) => [day, netTtcCents])).toEqual([
      ['2026-10-08', 6_000],
      ['2026-10-01', 10_000],
    ]);
    expect(groups[0]?.rows.map(({ invoiceId }) => invoiceId)).toEqual(['a', 'b']);
  });
});

describe('les mots d’une carte', () => {
  it('le numéro court et le moyen ; un avoir se nomme', () => {
    expect(shortLine(row({ number: 'FA-CRZ-2026-000027' }))).toBe('n° 27 · Prélèvement SEPA');
    expect(shortLine(row({ number: 'AV-CRZ-2026-000003', kind: 'credit_note' }))).toBe(
      'Avoir n° 3',
    );
  });

  it('le nom accessible dit le client, le montant et l’état', () => {
    expect(cardLabel(row({ clientName: 'Sherpa' }), 'Payée')).toMatch(/^Sherpa, 100,00.€, payée$/u);
  });
});

describe('les pastilles', () => {
  it('chacune se retrouve allumée après son choix, la recherche gardée', () => {
    for (const chip of FILTER_CHIPS) {
      const filters = filtersOfChip(chip, 'port');
      expect(activeChip(filters)).toBe(chip.key);
      expect(filters.client).toBe('port');
    }
  });

  it('un lot ou des dates venus d’un lien n’allument pas « Toutes »', () => {
    expect(activeChip({ ...NO_FILTERS, lot: NO_LOT })).toBeNull();
    expect(activeChip({ ...NO_FILTERS, from: '2026-10-01' })).toBeNull();
  });
});
