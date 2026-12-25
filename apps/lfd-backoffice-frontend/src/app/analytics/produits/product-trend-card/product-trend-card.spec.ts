import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type {
  BasketClientele,
  BasketGrain,
  ProductSalesTrendView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { Chart } from '../../../shared/chart/chart';
import { ProductSalesService } from '../product-sales.service';
import { ProductTrendCard } from './product-trend-card';

/** jsdom n'a pas de canvas : le graphe est doublé. */
@Component({ selector: 'app-chart', template: '' })
class ChartStub {
  readonly option = input<unknown>();
  readonly height = input('');
  readonly picked = output<string>();
}

class FakeApi {
  readonly asked: [BasketGrain, BasketClientele | null][] = [];
  failing = false;
  trend(grain: BasketGrain, clientele: BasketClientele | null): Promise<ProductSalesTrendView> {
    this.asked.push([grain, clientele]);
    return this.failing
      ? Promise.reject(new Error('panne'))
      : Promise.resolve({
          grain,
          spans: [{ from: '2026-12-14', to: '2026-12-18' }],
          families: [{ familyId: 'f', name: 'Viennoiseries', revenueHtCents: [100] }],
          products: [{ sku: 'VIE-1', name: 'Croissant', familyId: 'f', revenueHtCents: [100] }],
        });
  }
}

async function render(api: FakeApi) {
  TestBed.configureTestingModule({
    providers: [{ provide: ProductSalesService, useValue: api }],
  });
  TestBed.overrideComponent(ProductTrendCard, {
    remove: { imports: [Chart] },
    add: { imports: [ChartStub] },
  });
  const fixture = TestBed.createComponent(ProductTrendCard);
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, card: fixture.componentInstance };
}

describe('L’évolution des ventes', () => {
  it('un clic ouvre la famille, puis le produit, sans relire le serveur', async () => {
    const api = new FakeApi();
    const { card } = await render(api);
    const picked: string[] = [];
    card.picked.subscribe((sku) => picked.push(sku));
    card['pick']('f');
    expect(card['family']()).toBe('f');
    expect(picked).toEqual([]);
    card['pick']('VIE-1');
    expect(picked).toEqual(['VIE-1']);
    expect(api.asked).toEqual([['week', null]]);
  });

  it('relit quand la clientèle ou le pas change', async () => {
    const api = new FakeApi();
    const { fixture, card } = await render(api);
    fixture.componentRef.setInput('clientele', 'pro');
    await fixture.whenStable();
    card['chooseGrain']('month');
    await fixture.whenStable();
    expect(api.asked).toEqual([
      ['week', null],
      ['week', 'pro'],
      ['month', 'pro'],
    ]);
  });

  it('dit la panne', async () => {
    const api = new FakeApi();
    api.failing = true;
    const { host } = await render(api);
    expect(host.textContent).toContain('Impossible de charger l’évolution des ventes');
  });
});
