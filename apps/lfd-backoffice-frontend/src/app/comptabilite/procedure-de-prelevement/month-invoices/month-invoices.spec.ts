import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import type { MonthlyClosureView } from '@lfd/backoffice-contracts';

import { MonthInvoices, autopilotSentence } from './month-invoices';

/**
 * La carte nomme sa clôture, ses lots et ses devis en attente ; les factures
 * n'y sont pas. Les dates ne sont comparées qu'entre elles.
 */

const VIEW: MonthlyClosureView = {
  periodClosesAt: '2026-09-30T22:00:00.000Z',
  periodStartsAt: '2026-08-31T22:00:00.000Z',
  periodLabel: 'du 1er au 30 septembre 2026',
  modes: ['monthly'],
  issuableFrom: '2026-09-30T21:55:00.000Z',
  reached: true,
  floorAt: '2026-09-01T00:00:00.000Z',
  open: true,
  invoices: [
    {
      invoiceId: 'inv1',
      number: 'FA-LFD-2026-000001',
      payerCompanyId: 'c1',
      payerName: 'Boulangerie du Port',
      issuedOn: '2026-09-30',
      dueOn: '2026-10-15',
      totalCents: 10_550,
      orderCount: 2,
      mandateReference: null,
      unbillableOrders: ['CMD-9'],
    },
  ],
  signaled: [],
  autopilotRun: null,
  batches: [],
};

async function render(
  view: MonthlyClosureView | null,
  options: { readonly error?: string } = {},
): Promise<{ host: HTMLElement }> {
  TestBed.configureTestingModule({ imports: [MonthInvoices] });
  const fixture = TestBed.createComponent(MonthInvoices);
  fixture.componentRef.setInput('view', view);
  if (options.error !== undefined) {
    fixture.componentRef.setInput('error', options.error);
  }
  fixture.detectChanges();
  await fixture.whenStable();
  return { host: fixture.nativeElement as HTMLElement };
}

describe('MonthInvoices', () => {
  it('nomme sa clôture, sans répéter les factures de la table du dessus', async () => {
    const { host } = await render(VIEW);

    expect(host.textContent).toContain('La clôture du 1er au 30 septembre 2026');
    expect(host.textContent).not.toContain('FA-LFD-2026-000001');
  });

  it('un mois d’avant la mise en service le dit', async () => {
    const { host } = await render({ ...VIEW, open: false, invoices: [] });

    expect(host.querySelector('[data-invoices-not-open]')?.textContent).toContain(
      'gardent l’arrêté de facturation',
    );
  });

  it('rythmes mêlés : le titre dit les modes qui closent ici (M4c)', async () => {
    const { host } = await render({ ...VIEW, modes: ['monthly', 'weekly'] });

    expect(host.textContent).toContain(
      'La clôture du 1er au 30 septembre 2026 — clients hebdomadaires et mensuels',
    );
  });

  it('nomme les lots de la clôture, et en dit l’absence (M4c)', async () => {
    const withBatch = await render({
      ...VIEW,
      batches: [
        {
          batchId: 'b1',
          scheme: 'B2B',
          status: 'deposited',
          periodLabel: 'du 1er au 30 septembre 2026',
          lineCount: 2,
          totalCents: 21_100,
        },
      ],
    });
    expect(withBatch.host.querySelector('[data-closure-batch]')?.textContent).toMatch(
      /Lot du 1er au 30 septembre 2026 — B2B : déposé, 2 ligne\(s\), 211,00\s€/u,
    );
    TestBed.resetTestingModule();

    const upcoming = await render({ ...VIEW, reached: false, invoices: [] });
    expect(upcoming.host.querySelector('[data-closure-no-batch]')?.textContent).toContain(
      'Le lot se prépare après la clôture du 1er octobre 2026.',
    );
  });

  it('une lecture en échec ne montre que son message', async () => {
    const { host } = await render(null, { error: 'illisible' });

    expect(host.querySelector('[data-invoices-error]')?.textContent).toContain('illisible');
  });
});

describe('MonthInvoices — devis de période', () => {
  it('liste les devis en attente, chacun vers la fiche du payeur', async () => {
    TestBed.configureTestingModule({ imports: [MonthInvoices], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(MonthInvoices);
    fixture.componentRef.setInput('view', {
      ...VIEW,
      invoices: [],
      periodQuotes: [
        {
          quoteId: 'pq_1',
          number: 'D-20260930-1',
          version: 2,
          payerCompanyId: 'co_army',
          payerName: 'Caserne des Alpes',
          serviceCode: null,
          totalCents: 12_000,
          orderCount: 3,
          createdAt: '2026-10-01T08:00:00.000Z',
        },
      ],
    });
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    const table = host.querySelector('[data-quotes-table]');
    expect(table?.textContent).toContain('D-20260930-1 · v2');
    expect(table?.querySelector('a')?.getAttribute('href')).toBe(
      '/comptes-clients/co_army/facturation',
    );
    expect(host.querySelector('[data-invoices-quotes]')).not.toBeNull();
  });
});

describe('autopilotSentence', () => {
  it('dit l’issue de la tentative automatique, et le geste quand elle a échoué', () => {
    const run = {
      periodClosesAt: '2026-09-30T22:00:00.000Z',
      ranAt: '2026-09-30T20:15:00.000Z',
      message: null,
    };
    expect(autopilotSentence({ ...run, outcome: 'issued' })).toContain('émises automatiquement');
    expect(autopilotSentence({ ...run, outcome: 'failed', message: 'boum' })).toContain(
      'Le bouton la reprend',
    );
  });
});
