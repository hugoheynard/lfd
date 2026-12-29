import type { ManualInvoiceSummaryView, ManualQuoteSummaryView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { filteredDocuments, manualDocumentRows } from './manual-documents';

/** Les jours ne se comparent qu'entre eux : aucune horloge n'est lue. */
const quote = (over: Partial<ManualQuoteSummaryView> = {}): ManualQuoteSummaryView => ({
  id: 'q1',
  number: 'DV-CRZ-2026-000001',
  state: 'draft',
  legalEntity: { id: 'le1', name: 'Crazeativity' },
  createdOn: '2026-12-10',
  validUntil: '2027-01-10',
  buyerId: 'c1',
  buyerName: 'Hôtel des Cimes',
  buyerKind: 'company',
  activity: { id: 'unclassified', name: 'À ranger' },
  totalHtCents: 1000,
  totalTtcCents: 1055,
  invoice: null,
  ...over,
});

const invoice = (over: Partial<ManualInvoiceSummaryView> = {}): ManualInvoiceSummaryView => ({
  id: 'i1',
  number: 'FA-CRZ-2026-0001',
  legalEntity: { id: 'le1', name: 'Crazeativity' },
  issuedOn: '2026-12-20',
  dueOn: null,
  buyerId: 'c2',
  buyerName: 'Jeanne Martin',
  buyerKind: 'one_off_person',
  activity: { id: 'outside-ledger', name: 'Hors circuits' },
  totalHtCents: 2000,
  totalTtcCents: 2110,
  nothingDue: false,
  creditNotes: [],
  remainingCreditableCents: 2110,
  ...over,
});

describe('la liste commune des devis et des factures libres', () => {
  it('met un devis facturé et sa facture sur une seule ligne', () => {
    const rows = manualDocumentRows(
      [quote({ state: 'invoiced', invoice: { id: 'i1', number: 'FA-CRZ-2026-0001' } })],
      [invoice()],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      quote: { id: 'q1' },
      invoice: { id: 'i1' },
      state: 'invoiced',
      date: '2026-12-20',
      ledger: 'Hors circuits',
      totalTtcCents: 2110,
    });
  });

  it('garde une facture saisie sans devis, les plus récentes d’abord', () => {
    const rows = manualDocumentRows([quote()], [invoice()]);
    expect(rows.map(({ key, state }) => [key, state])).toEqual([
      ['i1', 'issued'],
      ['q1', 'draft'],
    ]);
  });

  it('filtre par état, par entité, et par nom ou numéro sans égard à la casse', () => {
    const rows = manualDocumentRows([quote()], [invoice()]);
    const all = { state: null, entityId: null, text: '' } as const;
    const keys = (filter: Parameters<typeof filteredDocuments>[1]) =>
      filteredDocuments(rows, filter).map(({ key }) => key);
    expect(keys(all)).toEqual(['i1', 'q1']);
    expect(keys({ ...all, state: 'draft' })).toEqual(['q1']);
    expect(keys({ ...all, text: 'jeanne' })).toEqual(['i1']);
    expect(keys({ ...all, text: 'dv-crz' })).toEqual(['q1']);
    expect(keys({ ...all, entityId: 'autre' })).toEqual([]);
  });
});
