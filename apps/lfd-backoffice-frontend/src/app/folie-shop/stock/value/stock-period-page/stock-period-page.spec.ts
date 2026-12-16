import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { parisToday } from '../../../../shared/paris-today';
import { settled } from '../../__tests__/settled';
import { grantReceiving } from '../../receiving/__tests__/receipt-fixture';
import { MARCH, VALUE_READ } from '../__tests__/value-fixture';
import { StockValueService } from '../data/stock-value.service';
import { StockPeriodPage } from './stock-period-page';

async function render(inputs: { readonly du?: string; readonly au?: string } = {}) {
  const refuse = () => vi.fn(async () => Promise.reject(new Error('hors ligne')));
  const api = {
    period: refuse(),
    salesCosts: refuse(),
    losses: refuse(),
    variances: refuse(),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(VALUE_READ),
      { provide: StockValueService, useValue: api },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(StockPeriodPage);
  fixture.componentRef.setInput('du', inputs.du);
  fixture.componentRef.setInput('au', inputs.au);
  await settled(fixture);
  return { fixture, page: fixture.componentInstance, api, navigate };
}

describe('StockPeriodPage', () => {
  it('sans adresse, lit le mois en cours ; avec, sa période, une fois par carte', async () => {
    const { fixture, page, api } = await render();
    const today = parisToday();
    expect(page.days()).toEqual({ from: `${today.slice(0, 7)}-01`, to: today });
    fixture.componentRef.setInput('du', MARCH.from);
    fixture.componentRef.setInput('au', MARCH.to);
    await settled(fixture);
    for (const read of Object.values(api)) {
      expect(read).toHaveBeenCalledTimes(2);
      expect(read).toHaveBeenLastCalledWith(MARCH, { offset: 0, limit: 50 });
    }
  });

  it('met la période choisie dans l’adresse', async () => {
    const { page, navigate } = await render();
    await page.show(MARCH);
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/periode'], {
      queryParams: { du: MARCH.from, au: MARCH.to },
    });
  });

  it('chaque carte dit son échec', async () => {
    const { fixture } = await render();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('fold-empty-state')).toHaveLength(4);
  });
});
