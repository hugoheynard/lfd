import { Component, input } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  AdoptionCounts,
  OrderAdoptionTrendView,
  RevenueGrain,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { Chart, type ChartOption } from '../../../shared/chart/chart';
import { OrderAdoptionService } from '../order-adoption.service';
import { OrderAdoptionTrend } from './order-adoption-trend';

/** jsdom n'a pas de canvas : le graphe est doublé, et montre ses valeurs. */
@Component({ selector: 'app-chart', template: '{{ values() }}' })
class ChartStub {
  readonly option = input.required<ChartOption>();
  readonly height = input('');
  protected values(): string {
    const { series } = this.option();
    const [first] = Array.isArray(series) ? series : [];
    return JSON.stringify(first?.data);
  }
}

const NONE: AdoptionCounts = { orders: 0, teamOrders: 0, clientOrders: 0, automaticOrders: 0 };

const trendOf = (grain: RevenueGrain): OrderAdoptionTrendView => ({
  grain,
  points: [
    { from: '2026-12-10', to: '2026-12-10', inAdvance: NONE, immediatePickup: NONE },
    {
      from: '2026-12-11',
      to: '2026-12-11',
      inAdvance: { orders: 4, teamOrders: 1, clientOrders: 3, automaticOrders: 0 },
      immediatePickup: { orders: 2, teamOrders: 2, clientOrders: 0, automaticOrders: 0 },
    },
  ],
  accounts: {
    inAdvance: [
      { clientKey: 'company:c1', companyId: 'c1', name: 'Le Piaf', orders: 4, teamOrders: 1 },
    ],
    immediatePickup: [
      { clientKey: 'person:u1', companyId: null, name: '', orders: 2, teamOrders: 2 },
    ],
  },
});

async function mount(
  trend: (grain: RevenueGrain) => Promise<OrderAdoptionTrendView>,
): Promise<ComponentFixture<OrderAdoptionTrend>> {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: OrderAdoptionService, useValue: { trend } }],
  });
  TestBed.overrideComponent(OrderAdoptionTrend, {
    remove: { imports: [Chart] },
    add: { imports: [ChartStub] },
  });
  const fixture = TestBed.createComponent(OrderAdoptionTrend);
  await fixture.whenStable();
  return fixture;
}

const measure = (fixture: ComponentFixture<OrderAdoptionTrend>, key: string) =>
  (fixture.nativeElement as HTMLElement).querySelector(`[data-measure="${key}"]`);

const cellsOf = (card: Element | null): readonly string[] =>
  [...(card?.querySelectorAll('tbody tr > *') ?? [])].map((cell) => cell.textContent.trim());

describe('OrderAdoptionTrend', () => {
  it('montre le taux de l’équipe, sans barre un jour sans commande, et le compte qui ouvre sa fiche', async () => {
    const fixture = await mount((grain) => Promise.resolve(trendOf(grain)));
    const card = measure(fixture, 'in_advance');
    const values = JSON.parse(card?.querySelector('app-chart')?.textContent ?? '[]') as {
      value: number | null;
    }[];

    expect(values.map(({ value }) => value)).toEqual([null, 25]);
    expect(cellsOf(card)).toEqual(['Le Piaf', '1', '4', '25 %']);
    expect(card?.querySelector('a')?.getAttribute('href')).toBe('/comptes-clients/c1');
  });

  it('montre les retraits immédiats en nombre, et un particulier sans lien', async () => {
    const fixture = await mount((grain) => Promise.resolve(trendOf(grain)));
    const card = measure(fixture, 'immediate_pickup');
    const values = JSON.parse(card?.querySelector('app-chart')?.textContent ?? '[]') as {
      value: number | null;
    }[];

    expect(values.map(({ value }) => value)).toEqual([0, 2]);
    expect(cellsOf(card)).toEqual(['Sans nom', '2']);
    expect(card?.querySelector('a')).toBeNull();
  });

  it('change le pas des deux mesures d’un seul geste', async () => {
    const trend = vi.fn((grain: RevenueGrain) => Promise.resolve(trendOf(grain)));
    const fixture = await mount(trend);

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('fold-view-toggle')).toHaveLength(1);
    [...host.querySelectorAll<HTMLElement>('fold-view-toggle button')]
      .find((button) => button.textContent?.includes('Semaines'))
      ?.click();
    await fixture.whenStable();

    expect(trend.mock.calls).toEqual([['day'], ['week']]);
  });

  it('dit la panne et propose de réessayer', async () => {
    const fixture = await mount(() => Promise.reject(new Error('500')));
    const text = (fixture.nativeElement as HTMLElement).textContent;

    expect(text).toContain('Impossible de charger l’évolution');
    expect(text).toContain('Réessayer');
  });
});
