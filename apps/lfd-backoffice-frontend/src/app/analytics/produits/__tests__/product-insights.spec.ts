import type { ProductSalesRow, ProductSalesTrendView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { trendSeriesOf } from '../product-insight-charts';
import { moverOf, topMoversOf } from '../product-movers';
import { productMapOf } from '../product-segments';

function row(sku: string, over: Partial<ProductSalesRow> = {}): ProductSalesRow {
  return {
    sku,
    name: sku,
    familyId: 'f',
    familyName: 'Viennoiseries',
    orders: 3,
    pieces: 3,
    weightGrams: 0,
    revenueHtCents: 1_000,
    previous: { orders: 2, pieces: 2, weightGrams: 0, revenueHtCents: 800 },
    clients: 2,
    returningClients: 1,
    topClientHtCents: 400,
    firstSale: false,
    ...over,
  };
}

const NOTHING = { orders: 0, pieces: 0, weightGrams: 0, revenueHtCents: 0 };

describe('Ce qui monte, ce qui baisse', () => {
  it('range les hausses puis les baisses, en euros, sans les stables', () => {
    const movers = topMoversOf([
      row('BAISSE', { revenueHtCents: 100 }),
      row('STABLE', { revenueHtCents: 800 }),
      row('PETITE', { revenueHtCents: 900 }),
      row('GRANDE', { revenueHtCents: 5_000 }),
    ]);
    expect(movers.map((mover) => [mover.sku, mover.gapCents])).toEqual([
      ['GRANDE', 4_200],
      ['PETITE', 100],
      ['BAISSE', -700],
    ]);
  });

  it('garde les huit plus fortes de chaque côté', () => {
    const rows = Array.from({ length: 20 }, (_, index) =>
      row(`P${String(index)}`, { revenueHtCents: 800 + (index - 10) * 10 }),
    );
    const gaps = topMoversOf(rows).map((mover) => mover.gapCents);
    expect(gaps).toEqual([90, 80, 70, 60, 50, 40, 30, 20, -30, -40, -50, -60, -70, -80, -90, -100]);
  });

  it('distingue une première vente, un retour et un arrêt', () => {
    expect(moverOf(row('A', { previous: NOTHING, firstSale: true })).story).toBe('first');
    expect(moverOf(row('A', { previous: NOTHING })).story).toBe('back');
    expect(moverOf(row('A', { ...NOTHING })).story).toBe('stopped');
    expect(moverOf(row('A')).story).toBeNull();
  });
});

describe('La carte des produits', () => {
  it('sépare les quatre groupes aux moyennes, sans les produits qui ne se vendent plus', () => {
    const map = productMapOf([
      row('PILIER', { clients: 10, returningClients: 10 }),
      row('NICHE', { clients: 2, returningClients: 2 }),
      row('ESSAI', { clients: 10, returningClients: 0 }),
      row('DISCRET', { clients: 2, returningClients: 0 }),
      row('ARRET', { ...NOTHING, clients: 0 }),
    ]);
    expect(map).toMatchObject({ averageClients: 6, averageReturning: 50 });
    expect(map?.points.map((point) => [point.row.sku, point.segment])).toEqual([
      ['PILIER', 'pillar'],
      ['NICHE', 'niche'],
      ['ESSAI', 'tried'],
      ['DISCRET', 'quiet'],
    ]);
  });

  it('signale un produit qui tient à un seul client : plus de la moitié, pas la moitié', () => {
    const map = productMapOf([
      row('A', { topClientHtCents: 501 }),
      row('B', { topClientHtCents: 500 }),
      row('C'),
      row('D'),
    ]);
    expect(map?.points.map((point) => point.dependent)).toEqual([true, false, false, false]);
  });

  it('ne compare pas trois produits', () => {
    expect(productMapOf([row('A'), row('B'), row('C')])).toBeNull();
  });
});

describe('L’évolution des ventes', () => {
  const product = (sku: string, name: string, cents: number, familyId: string | null = 'f') => ({
    sku,
    name,
    familyId,
    revenueHtCents: [cents, 0],
  });
  const view: ProductSalesTrendView = {
    grain: 'week',
    spans: [
      { from: '2026-12-07', to: '2026-12-13' },
      { from: '2026-12-14', to: '2026-12-16' },
    ],
    families: [{ familyId: 'f', name: 'Viennoiseries', revenueHtCents: [100, 0] }],
    products: [
      product('H', 'Autre famille', 5_000, null),
      product('A', 'Croissant', 900),
      product('B', 'Croissant', 800),
      ...Array.from({ length: 8 }, (_, index) =>
        product(`P${String(index)}`, `P${String(index)}`, 10),
      ),
    ],
  };

  it('montre les familles, puis les huit premiers produits de l’une et le reste', () => {
    expect(trendSeriesOf(view, null, new Map()).map((series) => series.key)).toEqual(['f']);
    const products = trendSeriesOf(view, 'f', new Map());
    expect(products).toHaveLength(9);
    expect(products[8]).toMatchObject({ key: null, name: 'Autres (2)', values: [20, 0] });
  });

  it('deux homonymes gardent chacun leur série', () => {
    const names = trendSeriesOf(view, 'f', new Map()).map((series) => series.name);
    expect(names.slice(0, 3)).toEqual(['Croissant (A)', 'Croissant (B)', 'P0']);
  });
});
