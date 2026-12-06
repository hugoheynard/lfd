import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { InvoiceRecapView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { IssuedInvoicesService } from '../issued-invoices.service';
import { RecapDesFacturesPage } from './recap-des-factures-page';

/** Des jours seulement affichés : aucun n'est comparé à l'horloge. */
const VIEW: InvoiceRecapView = {
  month: '2026-10',
  rows: [
    {
      invoiceId: 'inv_1',
      number: 'FA-LFD-2026-000001',
      kind: 'invoice',
      clientName: 'Le Bistrot',
      legalName: 'Bistrot du Port SARL',
      issuedOn: '2026-10-01',
      periodLabel: 'du 1er au 30 septembre 2026',
      totalTtcCents: 12_000,
      paymentMeans: 'sepa_debit',
      cycle: {
        code: 'PRL-261001-MQ',
        periods: [
          { mode: 'monthly', label: 'du 1er au 30 septembre 2026' },
          { mode: 'semimonthly', label: 'du 16 au 30 septembre 2026' },
        ],
        collectionDay: '2026-10-10',
      },
      settlement: 'unpaid',
      unpaidReason: 'bank_return',
      declarations: [],
      fileName: 'Le Bistrot-Bistrot du Port SARL-0926.pdf',
      downloads: [
        { byName: 'Léa Martin', at: '2026-10-02T08:00:00.000Z' },
        { byName: 'Paul Roux', at: '2026-10-01T08:00:00.000Z' },
      ],
      documentAvailable: true,
    },
    {
      invoiceId: 'inv_2',
      number: 'FA-LFD-2026-000002',
      kind: 'invoice',
      clientName: null,
      legalName: 'Café Rouge SAS',
      issuedOn: '2026-10-12',
      periodLabel: null,
      totalTtcCents: 3_000,
      paymentMeans: 'card',
      cycle: null,
      settlement: 'paid',
      unpaidReason: null,
      declarations: [{ state: 'paid', byName: 'Léa Martin', at: '2026-10-03T08:00:00.000Z' }],
      fileName: 'Café Rouge SAS-1026.pdf',
      downloads: [],
      documentAvailable: false,
    },
  ],
  netTtcCents: 15_000,
  unpaidTtcCents: 12_000,
};

async function render(view: InvoiceRecapView, asked: string[] = []): Promise<string> {
  TestBed.configureTestingModule({
    imports: [RecapDesFacturesPage],
    providers: [
      provideRouter([]),
      {
        provide: IssuedInvoicesService,
        useValue: {
          recap: (month: string) => {
            asked.push(month);
            return Promise.resolve(view);
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(RecapDesFacturesPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('RecapDesFacturesPage', () => {
  it('rend le client sur deux lignes, la période, le TTC, le moyen, le cycle et le PDF', async () => {
    const asked: string[] = [];
    const text = await render(VIEW, asked);

    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/^\d{4}-\d{2}$/);
    expect(text).toContain('Le Bistrot');
    expect(text).toContain('Bistrot du Port SARL');
    expect(text).toContain('Café Rouge SAS');
    expect(text).toContain('du 1er au 30 septembre 2026');
    expect(text).toContain('120,00');
    expect(text).toContain('Prélèvement SEPA');
    expect(text).toContain('Carte bancaire');
    expect(text).toContain('PRL-261001-MQ');
    expect(text).toContain('du 16 au 30 septembre 2026');
    expect(text).toContain('Retélécharger');
    expect(text).toContain('par Léa Martin le');
    expect(text).toContain('2 téléchargements');
    expect(text).toContain('Déclarer payée');
    expect(text).toContain('Déclarer impayée');
    expect(text).toContain('Déclarée payée par Léa Martin');
    expect(text).toContain('Télécharger la sélection (0)');
    expect(text).toContain('PDF pas encore produit');
    expect(text).toContain('150,00');
    expect(text).toContain('Impayée — rejet bancaire');
    expect(text).toContain('Payée');
  });

  it('sans pièce : l’état vide le dit', async () => {
    const text = await render({ month: '2026-10', rows: [], netTtcCents: 0, unpaidTtcCents: 0 });

    expect(text).toContain('Aucune pièce émise');
  });
});
