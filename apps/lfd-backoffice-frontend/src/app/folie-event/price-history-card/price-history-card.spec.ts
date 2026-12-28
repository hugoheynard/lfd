import { TestBed } from '@angular/core/testing';
import type { FolieEventPriceHistoryView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { refusal, settle } from '../__tests__/fixtures';
import { plain } from '../__tests__/refund-fixtures';
import { SalesService } from '../data/sales.service';
import { PriceHistoryCard } from './price-history-card';

const AT = '2030-01-10T21:00:00.000Z';
const HISTORY: FolieEventPriceHistoryView = {
  truncated: true,
  changes: [
    {
      id: '3',
      source: 'steps',
      at: AT,
      by: 'Marie',
      subject: 'Entrée · Nouvel An',
      from: [],
      to: ['dès le 50e billet : 25,00 €'],
    },
    {
      id: '2',
      source: 'ticket_types',
      at: AT,
      by: null,
      subject: '',
      from: [],
      to: ['Entrée, 15,00 € → Entrée, 20,00 €'],
    },
    { id: '1', source: 'recurring', at: AT, by: 'Paul', subject: 'Jeudis', from: ['A'], to: ['B'] },
  ],
};

async function render(view: FolieEventPriceHistoryView) {
  const priceHistory = vi.fn(async (_id: string) => view);
  TestBed.configureTestingModule({
    providers: [{ provide: SalesService, useValue: { priceHistory } }],
  });
  const fixture = TestBed.createComponent(PriceHistoryCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  return { fixture, root: fixture.nativeElement as HTMLElement, redraw, priceHistory };
}

describe('PriceHistoryCard', () => {
  it('dit le prix, l’auteur et d’où vient chaque changement', async () => {
    const { root } = await render(HISTORY);
    const [steps, list, recurring] = [...root.querySelectorAll('[data-change]')].map(plain);
    expect(steps).toContain('Marie');
    expect(steps).toContain('Aucun palier : le prix du tarif');
    expect(steps).toContain('dès le 50e billet : 25,00 €');
    expect(list).toContain('le système');
    expect(list).not.toContain('Retiré');
    expect(recurring).toContain('Événement récurrent « Jeudis »');
    expect(root.querySelector('[data-truncated]')).not.toBeNull();
  });

  it('se relit après un enregistrement de la page', async () => {
    const { fixture, redraw, priceHistory } = await render(HISTORY);
    fixture.componentRef.setInput('revision', 1);
    await redraw();
    expect(priceHistory).toHaveBeenCalledTimes(2);
  });

  it('aucun changement, puis une panne', async () => {
    const { fixture, root, redraw, priceHistory } = await render({ changes: [], truncated: false });
    expect(plain(root)).toContain('Aucun changement de prix');
    priceHistory.mockRejectedValueOnce(refusal('Panne.'));
    await fixture.componentInstance.load();
    await redraw();
    expect(root.querySelector('[data-retry]')).not.toBeNull();
  });
});
