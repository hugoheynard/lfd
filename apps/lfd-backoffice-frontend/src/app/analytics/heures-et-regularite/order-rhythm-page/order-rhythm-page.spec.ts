import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { OrderRhythmClient, OrderRhythmView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { heatGrid, sortedClients } from '../order-rhythm-format';
import { OrderRhythmService } from '../order-rhythm.service';
import { OrderRhythmPage } from './order-rhythm-page';

function client(over: Partial<OrderRhythmClient>): OrderRhythmClient {
  return {
    companyId: 'co_1',
    name: 'Bistro',
    nafCode: '56.10A',
    orders: 12,
    score: 92,
    habitDays: [2, 5],
    usualHour: 16,
    lastOrderDay: '2030-03-29',
    ...over,
  };
}

const VIEW: OrderRhythmView = {
  period: '90',
  source: 'client',
  span: { from: '2030-01-01', to: '2030-03-31' },
  orders: 13,
  cells: [
    { weekday: 2, hour: 16, orders: 10 },
    { weekday: 5, hour: 9, orders: 3 },
  ],
  families: [{ key: 'resto', label: 'Restaurants', clients: 2 }],
  nafCodes: [{ key: '5610A', label: '56.10A', clients: 2 }],
  clients: [client({}), client({ companyId: 'co_2', name: 'Neuf', score: null, habitDays: [] })],
};

async function mount(read: ReturnType<typeof vi.fn>): Promise<ComponentFixture<OrderRhythmPage>> {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: OrderRhythmService, useValue: { read } }],
  });
  const fixture = TestBed.createComponent(OrderRhythmPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}
const root = (fixture: ComponentFixture<OrderRhythmPage>) => fixture.nativeElement as HTMLElement;

describe('OrderRhythmPage', () => {
  it('lit trois mois de commandes passées par le client, et dessine la grille', async () => {
    const read = vi.fn(() => Promise.resolve(VIEW));
    const fixture = await mount(read);
    expect(read).toHaveBeenCalledWith({ period: '90', source: 'client', activity: null });
    const peak = root(fixture).querySelector('td[data-level="5"]');
    expect(peak?.getAttribute('title')).toBe('mardi, 16 h à 17 h : 10 commandes');
  });

  it('montre le rythme de chaque client, et ne note pas un client sans recul', async () => {
    const fixture = await mount(vi.fn(() => Promise.resolve(VIEW)));
    const scores = [...root(fixture).querySelectorAll('[data-score]')].map((el) => el.textContent);
    expect(scores).toEqual(['92', '—']);
    expect(root(fixture).textContent).toContain('mar, ven');
    expect(root(fixture).textContent).toContain('Pas assez de recul');
  });

  it('dit la panne et propose de réessayer', async () => {
    const fixture = await mount(vi.fn(() => Promise.reject(new Error('500'))));
    expect(root(fixture).textContent).toContain('Impossible de charger les heures');
    expect(root(fixture).textContent).toContain('Réessayer');
  });
});

describe('la grille et le tri', () => {
  it('garde ses 24 heures et ses sept jours, même pour une seule heure commandée', () => {
    const grid = heatGrid([{ weekday: 2, hour: 9, orders: 1 }]);
    expect(grid.hours).toHaveLength(24);
    expect(grid.rows).toHaveLength(7);
  });

  it('garde un client sans score en bas, dans les deux sens', () => {
    const clients = [
      client({ name: 'Neuf', score: null }),
      client({ name: 'Bas', score: 10 }),
      client({ name: 'Haut', score: 90 }),
    ];
    const names = (dir: 'asc' | 'desc') =>
      sortedClients(clients, { key: 'score', dir }).map(({ name }) => name);
    expect(names('desc')).toEqual(['Haut', 'Bas', 'Neuf']);
    expect(names('asc')).toEqual(['Bas', 'Haut', 'Neuf']);
  });
});
