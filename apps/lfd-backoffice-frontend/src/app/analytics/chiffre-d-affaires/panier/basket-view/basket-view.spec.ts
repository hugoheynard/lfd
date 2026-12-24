import { Component, input } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  BasketClientele,
  BasketGrain,
  BasketReportView,
  BasketTrendView,
  RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { Chart, type ChartOption } from '../../../../shared/chart/chart';
import { BasketFamilies } from '../basket-families/basket-families';
import { BasketService } from '../basket.service';
import { BasketView } from './basket-view';

/** jsdom n'a pas de canvas : le graphe est doublé, ses options sont éprouvées à part. */
@Component({ selector: 'app-chart', template: '' })
class ChartStub {
  readonly option = input.required<ChartOption>();
  readonly height = input('');
}

const PAINS = { familyId: 'p', name: 'Pains' };
const TARTES = { familyId: 't', name: 'Pâtisseries' };

function trendOf(grain: BasketGrain, orders = 2): BasketTrendView {
  const point = (from: string, bread: number, cakes: number) => ({
    from,
    to: from,
    orders,
    averageHtCents: orders === 0 ? null : bread + cakes,
    medianHtCents: orders === 0 ? null : 2_000,
    families: [
      { familyId: 'p', averageHtCents: bread },
      { familyId: 't', averageHtCents: cakes },
    ],
    tiers: { under_20: 1, from_20: 1, from_50: 0, from_100: 0 },
  });
  return {
    grain,
    families: [PAINS, TARTES],
    points: [point('2026-12-07', 3_000, 1_000), point('2026-12-14', 2_500, 2_500)],
  };
}

function reportOf(period: RevenuePeriodKey): BasketReportView {
  const side = (from: string, to: string, averageHtCents: number) => ({
    from,
    to,
    orders: 2,
    averageHtCents,
    medianHtCents: 2_000,
    flows: [{ familyId: 'p', tier: 'from_20' as const, averageHtCents }],
  });
  return {
    period,
    families: [PAINS, TARTES],
    current: side('2026-12-01', '2026-12-23', 5_000),
    previous: side('2026-11-01', '2026-11-23', 4_000),
    products: [
      {
        sku: 'BAG',
        name: 'Baguette',
        familyId: 'p',
        averageHtCents: 2_500,
        previousAverageHtCents: 3_000,
      },
      {
        sku: 'TAR',
        name: 'Tarte',
        familyId: 't',
        averageHtCents: 2_500,
        previousAverageHtCents: 1_000,
      },
    ],
  };
}

class FakeApi {
  readonly reports: [RevenuePeriodKey, string | null, BasketClientele | null][] = [];
  readonly trends: [BasketGrain, BasketClientele | null][] = [];
  orders = 2;
  failingTrend = false;
  report(period: RevenuePeriodKey, month: string | null, clientele: BasketClientele | null) {
    this.reports.push([period, month, clientele]);
    return Promise.resolve(reportOf(period));
  }
  trend(grain: BasketGrain, clientele: BasketClientele | null) {
    this.trends.push([grain, clientele]);
    return this.failingTrend
      ? Promise.reject(new Error('panne'))
      : Promise.resolve(trendOf(grain, this.orders));
  }
}

async function render(api: FakeApi) {
  TestBed.configureTestingModule({ providers: [{ provide: BasketService, useValue: api }] });
  for (const component of [BasketView, BasketFamilies]) {
    TestBed.overrideComponent(component, {
      remove: { imports: [Chart] },
      add: { imports: [ChartStub] },
    });
  }
  const fixture = TestBed.createComponent(BasketView);
  fixture.componentRef.setInput('period', 'month');
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, text: () => (host.textContent ?? '').replace(/\s+/gu, ' ') };
}

async function choose(fixture: ComponentFixture<BasketView>, label: string) {
  const host: HTMLElement = fixture.nativeElement;
  [...host.querySelectorAll<HTMLElement>('fold-view-toggle button')]
    .find((button) => button.textContent?.trim() === label)
    ?.click();
  await fixture.whenStable();
}

describe('BasketView', () => {
  it('montre les quatre diagrammes, et ce que chaque catégorie a gagné', async () => {
    const { host, text } = await render(new FakeApi());
    expect(
      [...host.querySelectorAll('[data-chart]')].map((chart) => chart.getAttribute('data-chart')),
    ).toEqual(['trend', 'families', 'flow', 'tiers']);
    const cakes = host.querySelector('[data-family="t"]')?.textContent ?? '';
    expect(cakes).toContain('25,00');
    expect(cakes).toContain('+15,00');
    expect(text()).toContain('Du 01/12/2026 au 23/12/2026, panier moyen 50,00');
  });

  it('la clientèle vaut pour toute la vue, le pas de temps pour l’évolution seule', async () => {
    const api = new FakeApi();
    const { fixture } = await render(api);
    await choose(fixture, 'Pros');
    await choose(fixture, 'Mois');
    expect(api.trends).toEqual([
      ['week', null],
      ['week', 'pro'],
      ['month', 'pro'],
    ]);
    expect(api.reports).toEqual([
      ['month', null, null],
      ['month', null, 'pro'],
    ]);
  });

  it('suit la période et le mois de la page, sans relire l’évolution', async () => {
    const api = new FakeApi();
    const { fixture } = await render(api);
    fixture.componentRef.setInput('month', '2026-11');
    await fixture.whenStable();
    expect(api.reports.at(-1)).toEqual(['month', '2026-11', null]);
    expect(api.trends).toHaveLength(1);
  });

  it('ouvre les articles d’une catégorie, comparés, puis les referme', async () => {
    const { fixture, host } = await render(new FakeApi());
    const cakes = host.querySelector<HTMLElement>('[data-family="t"]');
    cakes?.click();
    await fixture.whenStable();
    const products = host.querySelector('app-basket-products')?.textContent ?? '';
    expect(products).toContain('Tarte');
    expect(products).toContain('+15,00');
    expect(products).not.toContain('Baguette');
    cakes?.click();
    await fixture.whenStable();
    expect(host.querySelector('app-basket-products')).toBeNull();
  });

  it('montre le flux de la période d’avant', async () => {
    const { fixture, text } = await render(new FakeApi());
    await choose(fixture, 'Période d’avant');
    expect(text()).toContain('Du 01/11/2026 au 23/11/2026, panier moyen 40,00');
  });

  it('sans commande, le dit au lieu de courbes vides', async () => {
    const api = new FakeApi();
    api.orders = 0;
    const { host, text } = await render(api);
    expect(text()).toContain('Aucune commande sur ces dates');
    expect(host.querySelector('[data-chart="trend"]')).toBeNull();
  });

  it('une panne de l’évolution ne cache pas la période', async () => {
    const api = new FakeApi();
    api.failingTrend = true;
    const { host, text } = await render(api);
    expect(text()).toContain('Impossible de charger l’évolution du panier');
    expect(host.querySelector('[data-chart="flow"]')).not.toBeNull();
  });
});
