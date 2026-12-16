import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { StockValueService } from '../data/stock-value.service';
import { MonthExportCard } from './month-export-card';

async function render(monthExport: (month: string) => Promise<unknown>) {
  TestBed.configureTestingModule({
    providers: [{ provide: StockValueService, useValue: { monthExport } }],
  });
  const fixture = TestBed.createComponent(MonthExportCard);
  fixture.componentRef.setInput('today', '2025-04-02');
  await settled(fixture);
  return {
    fixture,
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
  };
}

describe('MonthExportCard', () => {
  it('propose le dernier mois fini, pas celui en cours', async () => {
    const monthExport = vi.fn(async () => Promise.reject(new Error('arrêt du test')));
    const { card } = await render(monthExport);
    await card.download();
    expect(monthExport).toHaveBeenCalledWith('2025-03');
  });

  it('un refus arrivé en fichier garde ses mots', async () => {
    const body = new Blob([JSON.stringify({ message: 'Le mois 2025-03 n’est pas fini.' })]);
    const { fixture, card, root } = await render(async () => Promise.reject({ error: body }));
    await card.download();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('n’est pas fini');
  });
});
