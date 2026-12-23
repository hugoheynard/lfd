import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { FolieEventSalesCurveView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { refusal, settle } from '../__tests__/fixtures';
import { plain } from '../__tests__/refund-fixtures';
import { Chart, type ChartOption } from '../../shared/chart/chart';
import { SalesService } from '../data/sales.service';
import { SalesCurveCard } from './sales-curve-card';

/** Le vrai graphe demande un canevas, que le navigateur simulé n'a pas. */
@Component({ selector: 'app-chart', template: '' })
class ChartStub {
  readonly option = input.required<ChartOption>();
  readonly height = input('');
}

const VIEW: FolieEventSalesCurveView = {
  ticketTypes: [
    { id: 'a', name: 'Entrée', days: [{ day: '2030-03-30', count: 2 }] },
    { id: 'b', name: 'Table', days: [{ day: '2030-04-01', count: 4 }] },
  ],
};

async function render(view: FolieEventSalesCurveView) {
  const salesCurve = vi.fn(async (_id: string) => view);
  TestBed.configureTestingModule({
    providers: [{ provide: SalesService, useValue: { salesCurve } }],
  });
  TestBed.overrideComponent(SalesCurveCard, {
    remove: { imports: [Chart] },
    add: { imports: [ChartStub] },
  });
  const fixture = TestBed.createComponent(SalesCurveCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, redraw, salesCurve };
}

describe('SalesCurveCard', () => {
  it('dit le total et chaque jour de vente, puis un seul tarif', async () => {
    const { card, root, redraw } = await render(VIEW);
    expect(plain(root.querySelector('[data-total]'))).toBe('6 places');
    expect(root.querySelectorAll('[data-day]')).toHaveLength(2);
    card.ticketTypeId.set('a');
    await redraw();
    expect(plain(root.querySelector('[data-total]'))).toBe('2 places');
    expect(root.querySelectorAll('[data-day]')).toHaveLength(1);
  });

  it('sans vente, le dit au lieu de dessiner', async () => {
    const { root } = await render({ ticketTypes: [{ id: 'a', name: 'Entrée', days: [] }] });
    expect(plain(root)).toContain('Aucune place prise');
    expect(root.querySelector('app-chart')).toBeNull();
  });

  it('un échec se dit et se réessaie', async () => {
    const { card, root, redraw, salesCurve } = await render(VIEW);
    salesCurve.mockRejectedValueOnce(refusal('Panne.'));
    await card.load();
    await redraw();
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(root.querySelector('[data-total]')).not.toBeNull();
  });
});
