import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { AdoptionCounts, OrderAdoptionView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { OrderAdoptionService } from '../order-adoption.service';
import { OrderAdoptionTrend } from '../order-adoption-trend/order-adoption-trend';
import { OrderAdoptionPage } from './order-adoption-page';

/** L'évolution a sa propre spec, et son graphe demande un canvas. */
@Component({ selector: 'app-order-adoption-trend', template: '' })
class TrendStub {}

const NONE: AdoptionCounts = { orders: 0, teamOrders: 0, clientOrders: 0, automaticOrders: 0 };

const VIEW: OrderAdoptionView = {
  period: 'month',
  current: { from: '2026-12-01', to: '2026-12-11' },
  previous: { from: '2026-11-01', to: '2026-11-11' },
  byHorizon: [
    {
      key: 'in_advance',
      current: { orders: 10, teamOrders: 4, clientOrders: 5, automaticOrders: 1 },
      previous: { orders: 8, teamOrders: 6, clientOrders: 2, automaticOrders: 0 },
    },
    { key: 'same_day', current: NONE, previous: NONE },
    {
      key: 'immediate_pickup',
      current: { orders: 7, teamOrders: 7, clientOrders: 0, automaticOrders: 0 },
      previous: NONE,
    },
  ],
};

async function mount(read: ReturnType<typeof vi.fn>): Promise<ComponentFixture<OrderAdoptionPage>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: OrderAdoptionService, useValue: { read } }],
  });
  TestBed.overrideComponent(OrderAdoptionPage, {
    remove: { imports: [OrderAdoptionTrend] },
    add: { imports: [TrendStub] },
  });
  const fixture = TestBed.createComponent(OrderAdoptionPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const root = (fixture: ComponentFixture<OrderAdoptionPage>) => fixture.nativeElement as HTMLElement;
const headline = (fixture: ComponentFixture<OrderAdoptionPage>, key: string) =>
  root(fixture).querySelector(`[data-headline="${key}"]`)?.textContent ?? '';

describe('OrderAdoptionPage', () => {
  it('donne le taux de l’équipe à l’avance, et le retrait immédiat à part, en nombre', async () => {
    const fixture = await mount(vi.fn(() => Promise.resolve(VIEW)));
    expect(headline(fixture, 'in_advance')).toContain('40 %');
    expect(headline(fixture, 'in_advance')).toContain('4 sur 10 commandes');
    expect(headline(fixture, 'in_advance')).toContain('75 % sur la période d’avant');
    expect(headline(fixture, 'immediate_pickup')).toContain('7');
    expect(headline(fixture, 'immediate_pickup')).not.toContain('%');
  });

  /** Régression : les colonnes n'avaient pas de valeur, et le tableau s'affichait vide. */
  it('remplit chaque cellule du tableau', async () => {
    const fixture = await mount(vi.fn(() => Promise.resolve(VIEW)));
    const [first] = root(fixture).querySelectorAll('tbody tr');
    const cells = [...(first?.children ?? [])].map((cell) => cell.textContent.trim());

    expect(cells).toEqual(['Pour le lendemain ou après', '10', '4', '5', '1', '40 %', '75 %']);
  });

  it('met un tiret, jamais 0 %, quand aucune commande n’existe', async () => {
    const empty = {
      ...VIEW,
      byHorizon: VIEW.byHorizon.map(({ key }) => ({ key, current: NONE, previous: NONE })),
    };
    const fixture = await mount(vi.fn(() => Promise.resolve(empty)));
    expect(headline(fixture, 'in_advance')).toContain('—');
    expect(headline(fixture, 'in_advance')).toContain('Rien à comparer');
  });

  it('dit la panne et propose de réessayer', async () => {
    const fixture = await mount(vi.fn(() => Promise.reject(new Error('500'))));
    expect(root(fixture).textContent).toContain('Impossible de charger l’adoption');
    expect(root(fixture).textContent).toContain('Réessayer');
  });
});
