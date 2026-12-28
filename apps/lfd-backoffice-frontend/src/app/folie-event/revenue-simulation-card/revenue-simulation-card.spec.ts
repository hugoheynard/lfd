import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieEventRevenueSimulationView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { refusal, settle } from '../__tests__/fixtures';
import { simulation } from '../__tests__/sale-fixtures';
import { SalesService } from '../data/sales.service';
import { RevenueSimulationCard } from './revenue-simulation-card';

async function render(read: () => Promise<FolieEventRevenueSimulationView>) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SalesService, useValue: { simulation: read } }],
  });
  const fixture = TestBed.createComponent(RevenueSimulationCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    (root.querySelector(selector)?.textContent ?? '').replace(/\s+/gu, ' ');
  return { fixture, root, text, redraw };
}

describe('RevenueSimulationCard', () => {
  it('montre le total et les tranches du serveur, ses limites, et mène au bilan', async () => {
    const { root, text } = await render(async () => simulation());
    expect(text('[data-total]')).toContain('3 500,00 €');
    expect(text('[data-type]')).toContain('100 billets à 15,00 € (prix de départ)');
    expect(text('[data-type]')).toContain('100 billets à 20,00 € (échelle de prix)');
    expect(root.querySelectorAll('[data-limits] li')).toHaveLength(3);
    expect(root.querySelector('[data-report]')?.getAttribute('href')).toBe(
      '/folie-event/evenements/ev_1/bilan',
    );
  });

  it('se relit après un enregistrement', async () => {
    const read = vi.fn(async () => simulation());
    const { fixture, text, redraw } = await render(read);
    read.mockResolvedValueOnce(simulation({ revenueCents: 100_000 }));
    fixture.componentRef.setInput('revision', 1);
    await redraw();
    expect(text('[data-total]')).toContain('1 000,00 €');
  });

  it('un échec se dit et se réessaie ; sans tarif, aucun total à zéro', async () => {
    const read = vi
      .fn(async () => simulation({ revenueCents: 0, ticketTypes: [] }))
      .mockRejectedValueOnce(refusal('Base en maintenance.'));
    const { root, redraw } = await render(read);
    expect(root.textContent).toContain('Base en maintenance.');
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(root.querySelector('[data-empty]')).not.toBeNull();
    expect(root.querySelector('[data-total]')).toBeNull();
  });
});
