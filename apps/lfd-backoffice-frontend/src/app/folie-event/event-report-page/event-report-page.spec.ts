import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieEventReportView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import { emptyReport, invoiceRefusal, report } from '../__tests__/report-fixtures';
import { RefundsService } from '../data/refunds.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventReportPage } from './event-report-page';

async function render(
  read: () => Promise<FolieEventReportView>,
  granted: readonly StaffPermission[] = ['folie_event_programme:read'],
) {
  const reportOf = vi.fn((_id: string) => read());
  const one = vi.fn(async (_id: string) => event());
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      permissions(...granted),
      notifyDouble().provider,
      { provide: TicketedEventsService, useValue: { one } },
      {
        provide: RefundsService,
        useValue: { report: reportOf, invoiceRefusals: async () => [invoiceRefusal('p_1')] },
      },
    ],
  });
  const fixture = TestBed.createComponent(EventReportPage);
  fixture.componentRef.setInput('id', 'ev_1');
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  const text = (selector: string) => root.querySelector(selector)?.textContent ?? null;
  return { fixture, root, text, redraw, reportOf };
}

describe('EventReportPage', () => {
  it('lit le bilan de l’événement, le nomme, et ramène à sa fiche', async () => {
    const { root, text, reportOf } = await render(async () => report());
    expect(reportOf).toHaveBeenCalledExactlyOnceWith('ev_1');
    expect(text('h1')).toContain('Bilan — Soirée');
    expect(root.querySelector('fold-back-link a')?.getAttribute('href')).toBe(
      '/folie-event/evenements/ev_1',
    );
  });

  it('les sorties ne retirent personne des venus', async () => {
    const { text } = await render(async () => report());
    expect(text('[data-attended]')).toContain('15');
    expect(text('[data-with-ticket]')).toContain('10');
    expect(text('[data-walk-ins]')).toContain('5');
    expect(text('[data-exits]')).toContain('7');
  });

  it('rien de vendu ni donné : un état vide, aucune table de zéros', async () => {
    const { root, text } = await render(async () => emptyReport());
    expect(text('[data-empty]')).toContain('Rien à compter');
    expect(root.querySelector('app-fe-report-tickets-card')).toBeNull();
    expect(root.querySelector('app-fe-report-money-card')).toBeNull();
  });

  it('de l’argent encaissé sans aucun billet n’est pas un bilan vide', async () => {
    const { root } = await render(async () => ({
      ...emptyReport(),
      revenue: { ...emptyReport().revenue, paidPurchases: 1, unticketedCents: 1000 },
    }));
    expect(root.querySelector('[data-empty]')).toBeNull();
    expect(root.querySelector('[data-unticketed]')).not.toBeNull();
  });

  it('reprendre une facture demande le droit d’écrire au programme', async () => {
    const reader = await render(async () => report());
    expect(reader.text('app-fe-invoice-refusals-card')).toContain('Acheteur p_1');
    expect(reader.root.querySelector('[data-retry-invoice]')).toBeNull();
    TestBed.resetTestingModule();
    const writer = await render(async () => report(), ['folie_event_programme:write']);
    expect(writer.root.querySelector('[data-retry-invoice]')).not.toBeNull();
  });

  it('un échec se dit dans les mots du serveur, et se réessaie', async () => {
    const read = vi.fn(async () => report()).mockRejectedValueOnce(refusal('Base en maintenance.'));
    const { root, text, redraw } = await render(read);
    expect(text('fold-empty-state')).toContain('Base en maintenance.');
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(text('[data-attended]')).toContain('15');
  });
});
