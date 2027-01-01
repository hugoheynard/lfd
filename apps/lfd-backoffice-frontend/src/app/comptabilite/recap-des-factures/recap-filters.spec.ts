import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  filteredRows,
  filtersFromParams,
  hasFilters,
  NO_FILTERS,
  NO_LOT,
  paramsOfFilters,
  type RecapFilters,
} from './recap-filters';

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
  row({ invoiceId: '14', cycle: lot('PRL-261014-H') }),
  row({
    invoiceId: '15',
    cycle: lot('PRL-261021-H'),
    settlement: 'unpaid',
    issuedOn: '2026-10-08',
  }),
  row({ invoiceId: '16', clientName: 'Café Été', paymentMeans: 'card', issuedOn: '2026-10-31' }),
  row({ invoiceId: '17', kind: 'credit_note', paymentMeans: 'none', settlement: 'not_applicable' }),
];
const ids = (filters: Partial<RecapFilters>): string[] =>
  filteredRows(ROWS, { ...NO_FILTERS, ...filters }).map(({ invoiceId }) => invoiceId);

describe('filteredRows', () => {
  it('cherche un client sans casse ni accents, et un numéro exact', () => {
    expect(ids({ client: 'cafe ete' })).toEqual(['16']);
    expect(ids({ client: 'port' })).toEqual(['14', '15', '16', '17']);
    expect(ids({ client: 'FA-CRZ-2026-000015' })).toEqual(['15']);
    expect(ids({ client: '000014' })).toEqual(['14']);
  });

  it('un lot, sans lot, ou tous', () => {
    expect(ids({ lot: 'PRL-261014-H' })).toEqual(['14']);
    expect(ids({ lot: NO_LOT })).toEqual(['16', '17']);
    expect(ids({})).toHaveLength(4);
  });

  it('le moyen, l’état, et les jours bornes comprises', () => {
    expect(ids({ means: 'none' })).toEqual([]);
    expect(ids({ means: 'credit_note' })).toEqual(['17']);
    expect(ids({ state: 'unpaid' })).toEqual(['15']);
    expect(ids({ state: 'paid' })).toEqual(['14', '16']);
    expect(ids({ from: '2026-10-08', to: '2026-10-31' })).toEqual(['15', '16']);
  });

  it('les filtres se cumulent', () => {
    expect(ids({ lot: NO_LOT, means: 'card', client: 'été' })).toEqual(['16']);
    expect(ids({ lot: 'PRL-261014-H', state: 'unpaid' })).toEqual([]);
  });
});

describe('l’adresse', () => {
  it('rend les filtres qu’elle a reçus, lot compris', () => {
    const filters: RecapFilters = {
      from: '2026-10-01',
      to: '2026-10-31',
      means: 'card',
      state: 'paid',
      lot: NO_LOT,
      client: 'port',
    };
    const params = paramsOfFilters(filters);
    expect(filtersFromParams((name) => params[name] ?? null)).toEqual(filters);
  });

  it('sait si un filtre est posé ; une recherche d’espaces n’en est pas un', () => {
    expect(hasFilters(NO_FILTERS)).toBe(false);
    expect(hasFilters({ ...NO_FILTERS, client: '  ' })).toBe(false);
    expect(hasFilters({ ...NO_FILTERS, lot: NO_LOT })).toBe(true);
  });
});
