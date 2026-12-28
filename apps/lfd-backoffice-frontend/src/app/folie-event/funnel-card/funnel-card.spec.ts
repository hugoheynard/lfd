import { TestBed } from '@angular/core/testing';
import type { FolieEventFunnelTotalView, FolieEventFunnelView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { refusal, settle } from '../__tests__/fixtures';
import { plain } from '../__tests__/refund-fixtures';
import { SalesService } from '../data/sales.service';
import { FunnelCard } from './funnel-card';

async function render(totals: readonly FolieEventFunnelTotalView[]) {
  const funnel = vi.fn(async (_id: string): Promise<FolieEventFunnelView> => ({
    totals,
    counts: [],
  }));
  TestBed.configureTestingModule({
    providers: [{ provide: SalesService, useValue: { funnel } }],
  });
  const fixture = TestBed.createComponent(FunnelCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, redraw, funnel };
}

describe('FunnelCard', () => {
  it('dit les sept étapes en mots, dans l’ordre, sans aucun taux', async () => {
    const { root } = await render([
      { step: 'paid', count: 12 },
      { step: 'viewed', count: 340 },
    ]);
    expect([...root.querySelectorAll('[data-step]')].map(plain)).toEqual([
      'Page vue340',
      'Séance choisie0',
      'Places gardées0',
      'Paiement commencé0',
      'Payé12',
      'Délai dépassé0',
      'Paiement refusé0',
    ]);
    expect(plain(root)).toContain('une commande sur deux séances compte deux fois');
    expect(plain(root)).not.toContain('%');
  });

  it('tout à zéro, dit que personne n’est passé', async () => {
    const { root } = await render([{ step: 'viewed', count: 0 }]);
    expect(plain(root.querySelector('fold-empty-state'))).toContain('Personne n’est encore passé');
    expect(root.querySelector('[data-step]')).toBeNull();
  });

  it('un échec se dit et se réessaie', async () => {
    const { card, root, redraw, funnel } = await render([{ step: 'viewed', count: 1 }]);
    funnel.mockRejectedValueOnce(refusal('Panne.'));
    await card.load();
    await redraw();
    expect(plain(root)).toContain('n’a pas pu être lu');
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(root.querySelector('[data-step]')).not.toBeNull();
  });
});
