import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  ProductClientsView,
  ProductSalesRow,
  ProductTrendView,
  RevenueGrain,
  RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { Chart, type ChartOption } from '../../../shared/chart/chart';
import { ProductSalesService } from '../product-sales.service';
import { ProductCompanions } from '../product-companions/product-companions';
import { ProductPanel, type ProductPanelData } from './product-panel';

/** jsdom n'a pas de canvas : le graphe est doublé. */
@Component({ selector: 'app-chart', template: '' })
class ChartStub {
  readonly option = input.required<ChartOption>();
  readonly height = input('');
}

/** « Achetés ensemble » a sa propre lecture, et sa propre suite. */
@Component({ selector: 'app-product-companions', template: '' })
class CompanionsStub {
  readonly sku = input('');
  readonly period = input('');
  readonly month = input<string | null>(null);
  readonly clientele = input<string | null>(null);
}

const SALES: ProductSalesRow = {
  sku: 'CROI-01',
  name: 'Croissant au beurre',
  familyId: null,
  familyName: 'Hors catalogue',
  orders: 7,
  pieces: 40,
  weightGrams: 0,
  revenueHtCents: 12_000,
  previous: { orders: 5, pieces: 30, weightGrams: 0, revenueHtCents: 8_000 },
  clients: 4,
  returningClients: 2,
  topClientHtCents: 9_000,
  firstSale: false,
};

const DATA: ProductPanelData = {
  sku: 'CROI-01',
  period: '90',
  month: null,
  clientele: 'pro',
  span: 'du 20/09/2026 au 18/12/2026',
};

class FakeApi {
  readonly grains: RevenueGrain[] = [];
  readonly periods: [string, RevenuePeriodKey, string | null][] = [];
  failingBars = false;
  bars(sku: string, grain: RevenueGrain): Promise<ProductTrendView> {
    this.grains.push(grain);
    if (this.failingBars) {
      return Promise.reject(new Error('panne'));
    }
    return Promise.resolve({
      sku,
      name: 'Croissant',
      grain,
      bars: [
        {
          from: '2026-12-01',
          to: '2026-12-18',
          orders: 2,
          pieces: 5,
          weightGrams: 0,
          revenueHtCents: 5_000,
        },
      ],
    });
  }
  clients(
    sku: string,
    period: RevenuePeriodKey,
    month: string | null,
  ): Promise<ProductClientsView> {
    this.periods.push([sku, period, month]);
    return Promise.resolve({
      sku,
      name: 'Croissant',
      period,
      from: '2026-09-20',
      to: '2026-12-18',
      clients: [
        {
          clientKey: 'company:a',
          kind: 'company',
          companyId: 'a',
          name: 'Hôtel des Cimes',
          orders: 3,
          pieces: 10,
          weightGrams: 1_500,
          revenueHtCents: 9_000,
        },
      ],
    });
  }
}

async function render(api: FakeApi, data: ProductPanelData = DATA) {
  TestBed.configureTestingModule({
    imports: [ProductPanel],
    providers: [
      provideRouter([]),
      { provide: ProductSalesService, useValue: api },
      { provide: FoldPanelRef, useValue: new FoldPanelRef(1, () => undefined) },
    ],
  });
  TestBed.overrideComponent(ProductPanel, {
    remove: { imports: [Chart, ProductCompanions] },
    add: { imports: [ChartStub, CompanionsStub] },
  });
  const fixture = TestBed.createComponent(ProductPanel);
  fixture.componentRef.setInput('data', data);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, text: () => (host.textContent ?? '').replace(/\s+/gu, ' ') };
}

describe('ProductPanel', () => {
  it('lit les barres et les clients du produit, sur la période de la page', async () => {
    const api = new FakeApi();
    const { host, text } = await render(api);
    expect(api.grains).toEqual(['day']);
    expect(api.periods).toEqual([['CROI-01', '90', null]]);
    expect(host.querySelector('app-chart')).not.toBeNull();
    expect(text()).toContain('10 pièces · 1,5 kg');
    expect(host.querySelector('a[href="/comptes-clients/a"]')?.textContent).toContain(
      'Hôtel des Cimes',
    );
  });

  it('donne d’abord les chiffres du produit, comparés à la période précédente', async () => {
    const { host } = await render(new FakeApi(), { ...DATA, sales: SALES });
    const figures = (host.querySelector('[data-figures]')?.textContent ?? '').replace(/\s+/gu, ' ');
    expect(figures).toContain('120,00');
    expect(figures).toContain('+50 %');
    expect(figures).toContain('avant : 30 pièces');
    expect(figures).toContain('dont 2 en ont repris');
  });

  it('un produit sans vente le dit, une page en panne se tait', async () => {
    const unsold = await render(new FakeApi(), { ...DATA, sales: null });
    expect(unsold.host.querySelector('[data-unsold]')).not.toBeNull();
    TestBed.resetTestingModule();
    const unknown = await render(new FakeApi());
    expect(unknown.host.querySelector('[data-unsold], [data-figures]')).toBeNull();
    // Le nom vient alors de l'évolution.
    expect(unknown.text()).toContain('Croissant');
  });

  it('change de pas de temps sans relire les clients', async () => {
    const api = new FakeApi();
    const { fixture, host } = await render(api);
    [...host.querySelectorAll<HTMLElement>('fold-view-toggle button')]
      .find((button) => button.textContent?.includes('Mois'))
      ?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(api.grains).toEqual(['day', 'month']);
    expect(api.periods).toHaveLength(1);
  });

  it('dit la panne des barres sans effacer les clients', async () => {
    const api = new FakeApi();
    api.failingBars = true;
    const { text } = await render(api);
    expect(text()).toContain('Impossible de charger l’évolution du produit');
    expect(text()).toContain('Hôtel des Cimes');
  });
});
